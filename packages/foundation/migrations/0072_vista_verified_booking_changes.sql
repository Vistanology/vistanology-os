CREATE OR REPLACE FUNCTION vista_private.guard_appointment_scheduling() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NOT pg_has_role(current_user, 'vista_migrate', 'USAGE') AND
    (NEW.booking_origin <> 'administrative' OR NEW.pending_reason IS NOT NULL OR NEW.hold_expires_at IS NOT NULL
      OR NEW.hold_session_hash IS NOT NULL OR NEW.hold_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_booking_origin', MESSAGE = 'Untrusted booking origin';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.organization_id, NEW.service_id, NEW.booking_origin, NEW.pending_reason, NEW.hold_expires_at,
        NEW.scheduling_policy_version, NEW.booking_price_cents, NEW.booking_deposit_cents, NEW.booking_time_zone,
        NEW.hold_session_hash, NEW.hold_network_hash, NEW.hold_request_hash) IS DISTINCT FROM
       (OLD.organization_id, OLD.service_id, OLD.booking_origin, OLD.pending_reason, OLD.hold_expires_at,
        OLD.scheduling_policy_version, OLD.booking_price_cents, OLD.booking_deposit_cents, OLD.booking_time_zone,
        OLD.hold_session_hash, OLD.hold_network_hash, OLD.hold_request_hash)
      OR (OLD.status IN ('expired','cancelled') AND NEW.status <> OLD.status) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_booking_state', MESSAGE = 'Invalid booking transition';
    END IF;
    IF OLD.pending_reason = 'payment_hold' THEN
      IF (NEW.status = 'confirmed' AND OLD.status = 'pending' AND
          (NEW.hold_confirmed_at IS NULL OR clock_timestamp() >= OLD.hold_expires_at))
        OR (OLD.status = 'pending' AND NEW.status = 'cancelled' AND clock_timestamp() >= OLD.hold_expires_at)
        OR ((NEW.starts_at, NEW.ends_at) IS DISTINCT FROM (OLD.starts_at, OLD.ends_at)
          AND (OLD.status <> 'pending' OR clock_timestamp() >= OLD.hold_expires_at)
          AND NOT (OLD.status='confirmed' AND NEW.status='confirmed' AND pg_has_role(current_user,'vista_migrate','USAGE')
            AND current_setting('vista.verified_paid_move',true) IS NOT DISTINCT FROM OLD.id::text)) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_hold_state', MESSAGE = 'Invalid hold transition';
      END IF;
      IF OLD.status = 'pending' THEN
        NEW.buffer_minutes := OLD.buffer_minutes;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION vista_private.pay_manage_confirmed(target uuid, booking uuid, day date, desired timestamptz, reason text, trace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE a public.appointment%ROWTYPE; p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE;
  selected record; operation text; actor uuid:=vista_private.actor_id(); previous timestamptz;
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,actor,'appointment.manage')
    OR (desired IS NULL AND NOT vista_private.has_organization_permission(target,actor,'finance.adjust')) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target,0));
  SELECT * INTO a FROM public.appointment WHERE organization_id=target AND id=booking AND pending_reason='payment_hold' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF desired IS NULL AND a.status='cancelled' THEN RETURN jsonb_build_object('status',a.status); END IF;
  IF a.status<>'confirmed' OR a.starts_at<=clock_timestamp() OR a.hold_confirmed_at IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.pay_intent WHERE organization_id=target AND appointment_id=booking
    AND application='scheduled' AND state='received' FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT FROM public.pay_ledger l WHERE l.organization_id=target AND l.intent_id=p.id
    AND l.kind='receipt' AND l.charge_ref=p.provider_charge AND l.amount_cents=p.expected_cents) THEN RETURN NULL; END IF;
  previous:=a.starts_at;
  IF desired IS NULL THEN
    IF length(trim(reason)) NOT BETWEEN 3 AND 240 THEN RETURN NULL; END IF;
    SELECT * INTO c FROM public.pay_connection WHERE organization_id=target AND id=p.connection_id;
    UPDATE public.appointment SET status='cancelled' WHERE id=a.id RETURNING * INTO a;
    UPDATE public.pay_intent SET application='review',state='review',version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
    PERFORM vista_private.pay_review_record(c,p.id,p.provider_charge,'paid_reservation_cancelled',trace);
    operation:='cancelled';
  ELSE
    IF desired=previous THEN RETURN jsonb_build_object('status',a.status,'startsAt',a.starts_at); END IF;
    IF desired<=clock_timestamp() OR day IS NULL THEN RETURN NULL; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule:' || target || ':' || a.professional_id || ':' || extract(isodow FROM day)::integer,0));
    PERFORM pg_advisory_xact_lock(hashtextextended('professional-occupancy:' || a.professional_user_id,0));
    SELECT v.starts_at,v.ends_at INTO selected
      FROM vista_private.available_appointment_slots(target,a.professional_id,a.service_id,day,a.id) v
      WHERE v.starts_at=desired;
    IF NOT FOUND OR selected.ends_at-selected.starts_at<>a.ends_at-a.starts_at THEN RETURN NULL; END IF;
    PERFORM set_config('vista.verified_paid_move',a.id::text,true);
    UPDATE public.appointment SET starts_at=selected.starts_at,ends_at=selected.ends_at,
      manage_expires_at=selected.ends_at+interval '7 days' WHERE id=a.id RETURNING * INTO a;
    PERFORM set_config('vista.verified_paid_move','',true);
    operation:='rescheduled';
  END IF;
  INSERT INTO public.appointment_history(organization_id,appointment_id,actor_id,actor_kind,action,previous_start,next_start,reason)
    VALUES(target,a.id,actor,'account',operation,previous,CASE WHEN operation='rescheduled' THEN a.starts_at END,reason);
  INSERT INTO public.audit_event(organization_id,actor_kind,actor_id,action,resource_id,correlation_id)
    VALUES(target,'account',actor,'appointment.' || operation,a.id,trace);
  INSERT INTO public.outbox_event(organization_id,type,resource_id,correlation_id)
    VALUES(target,'appointment.' || operation,a.id,trace);
  RETURN jsonb_build_object('status',a.status,'startsAt',a.starts_at);
END $$;

REVOKE ALL ON FUNCTION vista_private.pay_manage_confirmed(uuid,uuid,date,timestamptz,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_manage_confirmed(uuid,uuid,date,timestamptz,text,uuid) TO vista_app;

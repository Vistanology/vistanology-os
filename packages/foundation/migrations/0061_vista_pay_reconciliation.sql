CREATE OR REPLACE FUNCTION vista_private.pay_accept_event(connection uuid, digest text, event_ref text, event_type text, charge text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c public.pay_connection%ROWTYPE; inbox uuid;
BEGIN
  SELECT * INTO c FROM public.pay_connection WHERE id=connection AND webhook_digest=digest;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.pay_inbox(organization_id,connection_id,event_ref,event_type,charge_ref)
    VALUES (c.organization_id,c.id,event_ref,event_type,charge)
    ON CONFLICT ON CONSTRAINT pay_inbox_connection_id_event_ref_key DO NOTHING RETURNING id INTO inbox;
  IF inbox IS NOT NULL THEN INSERT INTO public.pay_job(organization_id,inbox_id) VALUES (c.organization_id,inbox); END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION vista_private.pay_finish(job uuid, lease_token uuid, result jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  j public.pay_job%ROWTYPE; p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; a public.appointment%ROWTYPE;
  e public.pay_inbox%ROWTYPE; r public.pay_refund%ROWTYPE; charge jsonb := result->'charge'; movement jsonb;
  kind text := result->>'kind'; code text; charge_id text := charge->>'id'; wait_seconds integer;
  valid_hold boolean; financial boolean; qr_data jsonb := nullif(result->'qr','null'::jsonb);
BEGIN
  SELECT * INTO j FROM public.pay_job WHERE id=job AND lease=lease_token AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  wait_seconds := least(3600, 15 * (2 ^ least(j.attempts,8))::integer);
  IF kind='skip' THEN PERFORM vista_private.pay_defer(j.id,NULL,1,true); RETURN true; END IF;
  IF j.inbox_id IS NOT NULL THEN
    SELECT * INTO e FROM public.pay_inbox WHERE id=j.inbox_id;
    SELECT * INTO c FROM public.pay_connection WHERE id=e.connection_id;
    SELECT * INTO p FROM public.pay_intent WHERE connection_id=c.id AND
      (provider_charge=e.charge_ref OR external_reference=charge->>'externalReference')
      ORDER BY (provider_charge=e.charge_ref) DESC NULLS LAST LIMIT 1;
  ELSE
    IF j.refund_id IS NOT NULL THEN SELECT * INTO r FROM public.pay_refund WHERE id=j.refund_id; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=coalesce(j.intent_id,r.intent_id);
    SELECT * INTO c FROM public.pay_connection WHERE id=p.connection_id;
  END IF;
  IF p.id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || p.organization_id,0));
    SELECT * INTO a FROM public.appointment WHERE organization_id=p.organization_id AND id=p.appointment_id FOR UPDATE;
    SELECT * INTO p FROM public.pay_intent WHERE id=p.id FOR UPDATE;
    valid_hold := a.status='pending' AND a.hold_expires_at>clock_timestamp() AND vista_private.has_active_vista_saude(p.organization_id);
  END IF;
  IF j.inbox_id IS NOT NULL AND kind NOT IN ('observation','missing') THEN
    PERFORM vista_private.pay_review_record(c,p.id,e.charge_ref,kind,j.id);
    PERFORM vista_private.pay_defer(j.id,kind,wait_seconds,false);
    RETURN true;
  END IF;
  IF j.inbox_id IS NOT NULL THEN
    UPDATE public.pay_inbox SET processed_at=clock_timestamp() WHERE id=e.id;
    IF p.id IS NULL OR p.provider_charge IS NULL THEN
      PERFORM vista_private.pay_review_record(c,p.id,e.charge_ref,CASE WHEN p.id IS NULL THEN 'unknown_charge' ELSE 'unbound_charge_event' END,j.id);
      PERFORM vista_private.pay_defer(j.id,NULL,1,true);
      RETURN true;
    END IF;
  END IF;

  IF kind IN ('submission_unknown','lookup_empty','duplicate_reference','configuration','account_mismatch','refund_ambiguous','provider_error','missing','rejected','refund_pending') THEN
    IF r.id IS NOT NULL THEN
      UPDATE public.pay_refund SET state=CASE WHEN kind='rejected' THEN 'failed'
        WHEN kind='refund_pending' THEN 'pending' ELSE 'submission_unknown' END
        WHERE id=r.id AND state NOT IN ('done','failed');
      IF kind='rejected' THEN
        UPDATE public.pay_intent SET state=CASE WHEN p.application='review' THEN 'review' ELSE 'received' END,
          version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state='refund_pending';
      END IF;
    ELSIF p.provider_charge IS NULL THEN
      UPDATE public.pay_intent SET state=CASE WHEN kind='rejected' THEN 'failed'
        WHEN kind='duplicate_reference' THEN 'review' ELSE 'submission_unknown' END,version=version+1,updated_at=clock_timestamp()
        WHERE id=p.id AND state IN ('issuing','submission_unknown','review');
    ELSIF NOT valid_hold THEN
      UPDATE public.pay_intent SET qr=NULL, state=CASE WHEN a.status='cancelled' THEN 'cancelled' ELSE 'expired' END,
        version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state IN ('payable','issuing','submission_unknown');
    END IF;
    IF kind <> 'refund_pending' THEN PERFORM vista_private.pay_review_record(c,p.id,coalesce(e.charge_ref,p.provider_charge),kind,j.id); END IF;
    PERFORM vista_private.pay_defer(j.id,kind,wait_seconds,j.inbox_id IS NOT NULL OR kind='rejected');
    RETURN true;
  END IF;

  code := CASE WHEN result->>'account' IS DISTINCT FROM p.account_ref OR c.account_ref IS DISTINCT FROM p.account_ref
    THEN 'account_mismatch' WHEN charge->>'externalReference' IS DISTINCT FROM p.external_reference THEN 'reference_mismatch'
    WHEN j.inbox_id IS NOT NULL AND charge_id IS DISTINCT FROM e.charge_ref THEN 'charge_mismatch'
    WHEN j.inbox_id IS NULL AND p.provider_charge IS NOT NULL AND charge_id IS DISTINCT FROM p.provider_charge THEN 'charge_mismatch'
    WHEN charge->>'currency' IS DISTINCT FROM p.currency THEN 'currency_mismatch'
    WHEN charge->>'method' IS DISTINCT FROM 'PIX' THEN 'method_mismatch'
    WHEN kind='bind' AND (charge->>'amountCents')::integer IS DISTINCT FROM p.expected_cents THEN 'amount_mismatch' END;
  IF code IS NOT NULL THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,code,j.id);
    UPDATE public.pay_intent SET state='review',application='review',qr=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id AND application<>'scheduled' AND state NOT IN ('received','refund_pending','refunded');
    PERFORM vista_private.pay_defer(j.id,code,wait_seconds,j.inbox_id IS NOT NULL);
    RETURN true;
  END IF;

  IF kind='bind' THEN
    IF p.provider_charge IS NULL THEN
      IF EXISTS(SELECT FROM public.pay_intent i WHERE i.connection_id=c.id AND i.provider_charge=charge_id AND i.id<>p.id) THEN
        PERFORM vista_private.pay_review_record(c,p.id,charge_id,'charge_already_bound',j.id);
        PERFORM vista_private.pay_defer(j.id,'charge_already_bound',3600,false);
        RETURN true;
      END IF;
      UPDATE public.pay_intent SET provider_charge=charge_id,version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
      PERFORM vista_private.pay_audit(p.organization_id,p.id,'charge_bound',j.id);
    END IF;
    PERFORM vista_private.pay_defer(j.id,NULL,1,false);
    RETURN true;
  END IF;

  financial := charge->>'status'='received' AND nullif(charge->>'receiptRef','') IS NOT NULL;
  IF financial THEN
    PERFORM vista_private.pay_record_receipt(p,c,charge,j.id);
  ELSIF charge->>'status'='received' THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'missing_pix_evidence',j.id);
    UPDATE public.pay_intent SET state='review',application='review',qr=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id AND application='unapplied' AND state NOT IN ('refund_pending','refunded');
  ELSIF charge_id=p.provider_charge AND r.id IS NULL AND p.state IN ('issuing','payable','submission_unknown','expired','cancelled') THEN
    IF (charge->>'amountCents')::integer IS DISTINCT FROM p.expected_cents THEN
      PERFORM vista_private.pay_review_record(c,p.id,charge_id,'amount_mismatch',j.id);
      UPDATE public.pay_intent SET state='review',application='review',qr=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
    ELSIF valid_hold AND charge->>'status'='payable' AND p.state NOT IN ('expired','cancelled') THEN
      UPDATE public.pay_intent SET state='payable',qr=coalesce(qr_data,qr),version=version+1,updated_at=clock_timestamp()
        WHERE id=p.id AND (state<>'payable' OR qr_data IS NOT NULL);
    ELSIF NOT valid_hold OR charge->>'status' IN ('cancelled','expired') THEN
      UPDATE public.pay_intent SET qr=NULL,state=CASE WHEN a.status='cancelled' OR charge->>'status'='cancelled' THEN 'cancelled' ELSE 'expired' END,
        version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state NOT IN ('cancelled','expired');
    END IF;
  END IF;

  FOR movement IN SELECT value FROM jsonb_array_elements(coalesce(result->'refunds','[]')) LOOP
    PERFORM vista_private.pay_record_refund(p,c,charge_id,movement,j.id);
  END LOOP;
  IF r.id IS NOT NULL AND NOT EXISTS(SELECT FROM public.pay_refund WHERE id=r.id AND state IN ('done','failed'))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(coalesce(result->'refunds','[]')) m WHERE m->>'marker'='vista-pay-' || r.id) THEN
    UPDATE public.pay_refund SET state='submission_unknown' WHERE id=r.id;
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'refund_not_located',j.id);
  END IF;
  IF r.id IS NOT NULL AND EXISTS(SELECT FROM public.pay_refund WHERE id=r.id AND state='failed') THEN
    UPDATE public.pay_intent SET state=CASE WHEN application='review' THEN 'review' ELSE 'received' END,
      version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state='refund_pending';
  END IF;
  PERFORM vista_private.pay_defer(j.id,NULL, CASE WHEN valid_hold THEN 45 WHEN r.id IS NOT NULL THEN wait_seconds ELSE 21600 END,
    j.inbox_id IS NOT NULL OR (r.id IS NOT NULL AND EXISTS(SELECT FROM public.pay_refund WHERE id=r.id AND state IN ('done','failed'))));
  RETURN true;
END $$;

CREATE FUNCTION vista_private.pay_detail(target uuid, intent uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'finance.read') THEN RETURN NULL; END IF;
  RETURN (SELECT jsonb_build_object('id',p.id,'appointmentId',p.appointment_id,'state',p.state,'application',p.application,
    'expectedCents',p.expected_cents,'totalCents',p.total_cents,'environment',p.environment,'externalReference',p.external_reference,
    'providerCharge',p.provider_charge,'holdDeadline',p.hold_deadline,
    'ledger',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.recorded_at,l.id) FROM (
      SELECT id,kind,amount_cents,net_cents,fee_cents,charge_ref,movement_ref,provider_paid_at,provider_paid_date,recorded_at
      FROM public.pay_ledger WHERE organization_id=target AND intent_id=intent ORDER BY recorded_at DESC,id DESC LIMIT 100
    ) l),'[]'),
    'refunds',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at,r.id) FROM (
      SELECT id,amount_cents,state,reason,created_at FROM public.pay_refund
      WHERE organization_id=target AND intent_id=intent ORDER BY created_at DESC,id DESC LIMIT 100
    ) r),'[]'))
    FROM public.pay_intent p WHERE p.organization_id=target AND p.id=intent);
END $$;

CREATE FUNCTION vista_private.pay_review_page(target uuid, cursor_at timestamptz, cursor_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'finance.read') THEN RETURN NULL; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.last_at DESC,r.id DESC) FROM (
    SELECT id,intent_id,charge_ref,reason,first_at,last_at,occurrences FROM public.pay_review
    WHERE organization_id=target AND (cursor_at IS NULL OR (last_at,id)<(cursor_at,cursor_id))
    ORDER BY last_at DESC,id DESC LIMIT 50
  ) r),'[]');
END $$;
REVOKE ALL ON FUNCTION vista_private.pay_detail(uuid,uuid), vista_private.pay_review_page(uuid,timestamptz,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_detail(uuid,uuid), vista_private.pay_review_page(uuid,timestamptz,uuid) TO vista_app;

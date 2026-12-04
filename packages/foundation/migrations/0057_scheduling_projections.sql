CREATE FUNCTION vista_private.scheduling_hold_open(deadline timestamptz, observed_at timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, public AS $$
  SELECT observed_at < deadline
$$;
REVOKE ALL ON FUNCTION vista_private.scheduling_hold_open(timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.scheduling_hold_open(timestamptz,timestamptz) TO vista_app, vista_worker;

CREATE OR REPLACE FUNCTION vista_private.raw_slot_inventory(
  target uuid, professional uuid, service uuid, local_day date, ignored_appointment uuid, include_occupied boolean
) RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT slot.start_time, slot.start_time + b.duration, b.user_id
  FROM (
    SELECT m.user_id, o.time_zone, make_interval(mins => coalesce(ps.duration_minutes,s.duration_minutes)) AS duration,
      make_interval(mins => coalesce(c.buffer_minutes,0)) AS buffer,
      (local_day + greatest(coalesce(x.begins_at,h.opens_at), c.opens_at)) AT TIME ZONE o.time_zone AS opens,
      (local_day + least(coalesce(x.ends_at,h.closes_at), c.closes_at)) AT TIME ZONE o.time_zone AS closes
    FROM public.professional_service ps
    JOIN public.organization o ON o.id = ps.organization_id
    JOIN public.clinic_service s ON s.organization_id = ps.organization_id AND s.id = ps.service_id
    JOIN public.clinic_professional p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id
    JOIN public.membership m ON m.organization_id = p.organization_id AND m.id = p.membership_id
    LEFT JOIN public.clinic_professional_hours h ON (h.organization_id,h.membership_id) = (p.organization_id,p.membership_id)
      AND h.weekday = extract(isodow FROM local_day)
    LEFT JOIN public.clinic_schedule_window x ON (x.organization_id,x.professional_id) = (p.organization_id,p.membership_id)
      AND x.type = 'hours' AND x.day = local_day
    LEFT JOIN public.clinic_settings c ON c.organization_id = ps.organization_id
    WHERE ps.organization_id = target AND ps.professional_id = professional AND ps.service_id = service
      AND ps.active AND s.active AND p.active AND m.status = 'active' AND (h.weekday IS NOT NULL OR x.id IS NOT NULL)
      AND local_day BETWEEN (statement_timestamp() AT TIME ZONE o.time_zone)::date
        AND (statement_timestamp() AT TIME ZONE o.time_zone)::date + 366
      AND NOT EXISTS (SELECT FROM public.schedule_block b WHERE b.organization_id = target AND b.day = local_day
        AND (b.professional_id IS NULL OR b.professional_id = professional))
  ) b
  CROSS JOIN LATERAL generate_series(b.opens, b.closes - b.duration, b.duration + b.buffer) AS slot(start_time)
  WHERE slot.start_time > statement_timestamp()
    AND NOT EXISTS (SELECT FROM public.clinic_schedule_window window_rule
      WHERE window_rule.organization_id = target AND window_rule.type = 'block'
        AND (window_rule.professional_id IS NULL OR window_rule.professional_id = professional)
        AND (window_rule.day = local_day OR window_rule.weekday = extract(isodow FROM local_day))
        AND tstzrange((local_day + window_rule.begins_at) AT TIME ZONE b.time_zone,
          (local_day + window_rule.ends_at) AT TIME ZONE b.time_zone, '[)')
          && tstzrange(slot.start_time, slot.start_time + b.duration, '[)'))
    AND (include_occupied OR NOT EXISTS (
      SELECT FROM public.appointment a WHERE a.professional_user_id = b.user_id AND a.status IN ('pending', 'confirmed')
        AND (a.pending_reason IS DISTINCT FROM 'payment_hold' OR a.status = 'confirmed' OR a.hold_expires_at > clock_timestamp())
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tsrange(a.starts_at AT TIME ZONE 'UTC', (a.ends_at AT TIME ZONE 'UTC') + make_interval(mins => a.buffer_minutes), '[)')
          && tsrange(slot.start_time AT TIME ZONE 'UTC', (slot.start_time AT TIME ZONE 'UTC') + b.duration + b.buffer, '[)')
    ))
  ORDER BY slot.start_time
$$;

CREATE OR REPLACE FUNCTION vista_private.public_catalog(lookup text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'name', ctx.clinic_name, 'timeZone', ctx.zone, 'careMode', ctx.care_mode,
    'today', (statement_timestamp() AT TIME ZONE ctx.zone)::date::text,
    'policy', (SELECT jsonb_build_object('approval', ctx.approval, 'approvalWorkMinutes', s.approval_work_minutes,
      'selfServiceCutoffHours', s.self_service_cutoff_hours) FROM public.public_booking_settings s WHERE s.organization_id = ctx.tenant),
    'branding', (SELECT jsonb_build_object('accentColor', s.accent_color, 'logoImage', s.logo_image)
      FROM public.clinic_settings s WHERE s.organization_id = ctx.tenant),
    'services', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('serviceId', s.id, 'service', s.name, 'durationMinutes', s.duration_minutes,
        'professionalId', p.membership_id, 'professional', u.name) ||
        CASE WHEN s.scheduling_policy IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
          'bookingMode', CASE WHEN s.scheduling_policy->>'automatic' = 'false' OR s.scheduling_policy->>'requiresEvaluation' = 'true'
            THEN 'staff_review' WHEN vista_private.scheduling_deposit(s.price_cents, s.scheduling_policy) > 0
            THEN CASE WHEN ctx.approval = 'automatic' THEN 'payment_hold' ELSE 'staff_review' END ELSE 'standard' END
        ) END ORDER BY s.name, u.name, s.id, p.membership_id)
      FROM public.professional_service ps
      JOIN public.clinic_service s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id AND p.active
      JOIN public.membership m ON m.organization_id = p.organization_id AND m.id = p.membership_id AND m.status = 'active'
      JOIN public.auth_user u ON u.id = m.user_id
      WHERE ps.organization_id = ctx.tenant AND ps.active AND ps.public_enabled
    ), '[]'::jsonb),
    'insurance', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('planId', p.id, 'plan', p.name, 'provider', o.name,
        'serviceId', e.service_id, 'professionalId', e.professional_id, 'authorizationRequired', e.authorization_required)
        ORDER BY o.name, p.name, p.id, e.service_id, e.professional_id)
      FROM public.insurance_eligibility e
      JOIN public.insurance_plan p ON p.organization_id = e.organization_id AND p.id = e.plan_id AND p.active
      JOIN public.insurance_provider o ON o.organization_id = p.organization_id AND o.id = p.provider_id AND o.active
      JOIN public.professional_service ps ON ps.organization_id = e.organization_id AND ps.professional_id = e.professional_id
        AND ps.service_id = e.service_id AND ps.active AND ps.public_enabled
      JOIN public.clinic_service s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional pr ON pr.organization_id = ps.organization_id AND pr.membership_id = ps.professional_id AND pr.active
      JOIN public.membership m ON m.organization_id = pr.organization_id AND m.id = pr.membership_id AND m.status = 'active'
      WHERE e.organization_id = ctx.tenant AND e.active AND ctx.care_mode <> 'particular'
    ), '[]'::jsonb)
  ) FROM vista_private.public_context(lookup) ctx
$$;

CREATE OR REPLACE FUNCTION vista_private.simulate_appointment_message(event uuid, lease uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.simulated_delivery (organization_id, event_id, type, masked_recipient, content)
  SELECT o.organization_id, o.id, o.type, '•••' || right(p.phone, 4),
    CASE o.type
      WHEN 'appointment.requested' THEN CASE WHEN a.pending_reason = 'payment_hold' THEN 'Seu horário aguarda o sinal.' ELSE 'Sua solicitação de horário aguarda aprovação.' END
      WHEN 'appointment.booked' THEN 'Seu horário foi confirmado.'
      WHEN 'appointment.approved' THEN CASE WHEN a.pending_reason = 'payment_hold' THEN 'Seu horário foi confirmado.' ELSE 'A clínica aprovou sua reserva.' END
      WHEN 'appointment.rescheduled' THEN 'O horário do seu atendimento foi alterado.'
      WHEN 'appointment.cancelled' THEN 'Seu horário foi cancelado.'
      WHEN 'appointment.expired' THEN 'Sua solicitação de horário expirou.'
      WHEN 'appointment.reminder' THEN 'Você tem um atendimento agendado. Consulte a reserva para confirmar presença.'
      WHEN 'appointment.whatsapp_opt_in' THEN 'Você habilitou avisos sobre sua reserva.'
    END
  FROM public.outbox_event AS o
  JOIN public.appointment AS a ON a.organization_id = o.organization_id AND a.id = o.resource_id
  JOIN public.patient AS p ON p.organization_id = a.organization_id AND p.id = a.patient_id
  LEFT JOIN public.appointment_reminder AS r ON r.organization_id = o.organization_id AND r.event_id = o.id
  WHERE o.id = event AND o.lease_token = lease AND o.lease_until > clock_timestamp()
    AND o.completed_at IS NULL AND o.failed_at IS NULL
    AND o.organization_id = vista_private.organization_id()
    AND o.id = nullif(current_setting('vista.event_id', true), '')::uuid
    AND o.type IN ('appointment.requested', 'appointment.booked', 'appointment.approved', 'appointment.rescheduled',
      'appointment.cancelled', 'appointment.expired', 'appointment.reminder', 'appointment.whatsapp_opt_in')
    AND p.whatsapp_allowed AND p.phone IS NOT NULL
    AND (o.type <> 'appointment.reminder' OR (a.status = 'confirmed' AND a.starts_at = r.expected_start AND a.starts_at > clock_timestamp()))
  ON CONFLICT DO NOTHING
$$;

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
          (NEW.hold_confirmed_at IS NULL OR NOT vista_private.scheduling_hold_open(OLD.hold_expires_at, clock_timestamp())))
        OR (NEW.status = 'cancelled' AND OLD.status <> NEW.status AND (OLD.status = 'confirmed' OR
          NOT vista_private.scheduling_hold_open(OLD.hold_expires_at, clock_timestamp())))
        OR ((NEW.starts_at, NEW.ends_at) IS DISTINCT FROM (OLD.starts_at, OLD.ends_at)
          AND (OLD.status <> 'pending' OR clock_timestamp() >= OLD.hold_expires_at)) THEN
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

CREATE OR REPLACE FUNCTION vista_private.confirm_verified_scheduling_hold(target uuid, booking uuid, correlation uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  verified_at timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target, 0));
  SELECT * INTO booked FROM public.appointment a WHERE a.organization_id = target AND a.id = booking
    AND a.pending_reason = 'payment_hold' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF booked.status = 'confirmed' THEN RETURN true; END IF;
  verified_at := clock_timestamp();
  IF booked.status <> 'pending' OR NOT vista_private.scheduling_hold_open(booked.hold_expires_at, verified_at)
    OR NOT vista_private.has_active_vista_saude(target) THEN RETURN false; END IF;
  UPDATE public.appointment SET status = 'confirmed', hold_confirmed_at = verified_at
    WHERE id = booking AND vista_private.scheduling_hold_open(hold_expires_at, clock_timestamp());
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM vista_private.record_nonaccount_appointment(target, booking, 'system', 'approved', booked.starts_at, booked.starts_at, correlation);
  RETURN true;
END
$$;

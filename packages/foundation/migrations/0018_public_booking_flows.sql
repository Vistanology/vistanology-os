ALTER TABLE appointment ADD CONSTRAINT appointment_no_professional_overlap EXCLUDE USING gist (
  professional_user_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&
) WHERE (status IN ('pending', 'confirmed'));

ALTER TABLE public_booking_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_booking_settings FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public_booking_settings TO vista_app;
GRANT UPDATE (public_enabled) ON professional_service TO vista_app;
GRANT UPDATE (insurance_authorization_ref) ON appointment TO vista_app;
CREATE POLICY maintenance ON public_booking_settings TO vista_migrate USING (true) WITH CHECK (true);
CREATE POLICY scoped_public_configuration ON public_booking_settings TO vista_app
  USING (vista_private.can_configure_clinic(organization_id))
  WITH CHECK (vista_private.can_configure_clinic(organization_id));

CREATE FUNCTION vista_private.slot_inventory(
  target uuid, professional uuid, service uuid, local_day date, ignored_appointment uuid DEFAULT NULL
) RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT slot.start_time, slot.start_time + bounds.duration, bounds.user_id
  FROM (
    SELECT m.user_id, make_interval(mins => s.duration_minutes) AS duration,
      (local_day + greatest(h.opens_at, COALESCE(c.opens_at, h.opens_at))) AT TIME ZONE o.time_zone AS opens,
      (local_day + least(h.closes_at, COALESCE(c.closes_at, h.closes_at))) AT TIME ZONE o.time_zone AS closes
    FROM public.professional_service AS ps
    JOIN public.organization AS o ON o.id = ps.organization_id
    JOIN public.clinic_service AS s ON s.organization_id = ps.organization_id AND s.id = ps.service_id
    JOIN public.clinic_professional AS p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id
    JOIN public.membership AS m ON m.organization_id = p.organization_id AND m.id = p.membership_id
    JOIN public.clinic_professional_hours AS h ON h.organization_id = p.organization_id AND h.membership_id = p.membership_id
    LEFT JOIN public.clinic_settings AS c ON c.organization_id = ps.organization_id
    WHERE ps.organization_id = target AND ps.professional_id = professional AND ps.service_id = service
      AND ps.active AND s.active AND p.active AND m.status = 'active'
      AND h.weekday = extract(isodow FROM local_day)
      AND local_day >= (statement_timestamp() AT TIME ZONE o.time_zone)::date
      AND local_day <= (statement_timestamp() AT TIME ZONE o.time_zone)::date + 366
      AND NOT EXISTS (
        SELECT FROM public.schedule_block AS b WHERE b.organization_id = target AND b.day = local_day
          AND (b.professional_id IS NULL OR b.professional_id = professional)
      )
  ) AS bounds
  CROSS JOIN LATERAL generate_series(bounds.opens, bounds.closes - bounds.duration, bounds.duration) AS slot(start_time)
  WHERE slot.start_time > statement_timestamp()
    AND NOT EXISTS (
      SELECT FROM public.appointment AS a WHERE a.professional_user_id = bounds.user_id AND a.status IN ('pending', 'confirmed')
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(slot.start_time, slot.start_time + bounds.duration, '[)')
    )
  ORDER BY slot.start_time
$$;
REVOKE ALL ON FUNCTION vista_private.slot_inventory(uuid, uuid, uuid, date, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION vista_private.available_appointment_slots(
  target uuid, professional uuid, service uuid, local_day date, ignored_appointment uuid DEFAULT NULL
) RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.* FROM vista_private.slot_inventory(target, professional, service, local_day, ignored_appointment) AS i
  WHERE vista_private.can_manage_appointments(target)
$$;

CREATE OR REPLACE FUNCTION vista_private.appointments_conflict_with_hours(
  target uuid, member uuid, local_weekday integer, opens time, closes time
) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT FROM public.appointment AS a JOIN public.organization AS o ON o.id = a.organization_id
    WHERE a.organization_id = target AND a.professional_id = member AND a.status IN ('pending', 'confirmed')
      AND a.starts_at > statement_timestamp()
      AND extract(isodow FROM a.starts_at AT TIME ZONE o.time_zone) = local_weekday
      AND ((a.starts_at AT TIME ZONE o.time_zone)::time < opens OR (a.ends_at AT TIME ZONE o.time_zone)::time > closes)
  )
$$;

CREATE FUNCTION vista_private.public_context(lookup text)
RETURNS TABLE (tenant uuid, clinic_name text, zone text, care_mode text, approval text, notice integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT o.id, o.name, o.time_zone, c.care_mode, c.approval, s.minimum_notice_minutes
  FROM public.organization AS o JOIN public.clinic_settings AS c ON c.organization_id = o.id
  JOIN public.public_booking_settings AS s ON s.organization_id = o.id
  WHERE o.slug = lookup AND s.active AND c.step = 7 AND vista_private.has_active_vista_saude(o.id)
$$;
REVOKE ALL ON FUNCTION vista_private.public_context(text) FROM PUBLIC;

CREATE FUNCTION vista_private.public_catalog(lookup text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'name', ctx.clinic_name, 'timeZone', ctx.zone, 'careMode', ctx.care_mode,
    'services', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('serviceId', s.id, 'service', s.name, 'professionalId', p.membership_id, 'professional', u.name)
        ORDER BY s.name, u.name, s.id, p.membership_id)
      FROM public.professional_service AS ps
      JOIN public.clinic_service AS s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional AS p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id AND p.active
      JOIN public.membership AS m ON m.organization_id = p.organization_id AND m.id = p.membership_id AND m.status = 'active'
      JOIN public.auth_user AS u ON u.id = m.user_id
      WHERE ps.organization_id = ctx.tenant AND ps.active AND ps.public_enabled
    ), '[]'::jsonb),
    'insurance', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('planId', p.id, 'plan', p.name, 'provider', o.name, 'serviceId', e.service_id,
        'professionalId', e.professional_id) ORDER BY o.name, p.name, p.id)
      FROM public.insurance_eligibility AS e
      JOIN public.insurance_plan AS p ON p.organization_id = e.organization_id AND p.id = e.plan_id AND p.active
      JOIN public.insurance_provider AS o ON o.organization_id = p.organization_id AND o.id = p.provider_id AND o.active
      JOIN public.professional_service AS ps ON ps.organization_id = e.organization_id AND ps.professional_id = e.professional_id
        AND ps.service_id = e.service_id AND ps.active AND ps.public_enabled
      WHERE e.organization_id = ctx.tenant AND e.active AND ctx.care_mode <> 'particular'
    ), '[]'::jsonb)
  )
  FROM vista_private.public_context(lookup) AS ctx
$$;

CREATE FUNCTION vista_private.public_approval_deadline(target uuid, requested_at timestamptz)
RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  zone text;
  opens time;
  closes time;
  day date;
  start_window timestamptz;
  end_window timestamptz;
  remaining interval := interval '2 hours';
BEGIN
  SELECT o.time_zone, c.opens_at, c.closes_at INTO zone, opens, closes
  FROM public.organization AS o JOIN public.clinic_settings AS c ON c.organization_id = o.id WHERE o.id = target;
  IF NOT FOUND THEN RETURN NULL; END IF;
  day := (requested_at AT TIME ZONE zone)::date;
  FOR i IN 0..14 LOOP
    IF extract(isodow FROM day) <= 5 AND NOT EXISTS (
      SELECT FROM public.schedule_block AS b WHERE b.organization_id = target AND b.day = day AND b.professional_id IS NULL
    ) THEN
      start_window := greatest(requested_at, (day + opens) AT TIME ZONE zone);
      end_window := (day + closes) AT TIME ZONE zone;
      IF end_window > start_window THEN
        IF end_window - start_window >= remaining THEN RETURN start_window + remaining; END IF;
        remaining := remaining - (end_window - start_window);
      END IF;
    END IF;
    day := day + 1;
  END LOOP;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION vista_private.public_approval_deadline(uuid, timestamptz) FROM PUBLIC;

CREATE FUNCTION vista_private.online_inventory(lookup text, professional uuid, service uuid, day date, plan uuid, ignored uuid DEFAULT NULL)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, user_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT slot.*
  FROM vista_private.public_context(lookup) AS ctx
  JOIN public.professional_service AS ps ON ps.organization_id = ctx.tenant AND ps.professional_id = professional
    AND ps.service_id = service AND ps.active AND ps.public_enabled
  CROSS JOIN LATERAL vista_private.slot_inventory(ctx.tenant, professional, service, day, ignored) AS slot
  WHERE ((plan IS NULL AND ctx.care_mode <> 'insurance') OR (
    plan IS NOT NULL AND ctx.care_mode <> 'particular' AND EXISTS (
      SELECT FROM public.insurance_eligibility AS e
      JOIN public.insurance_plan AS p ON p.organization_id = e.organization_id AND p.id = e.plan_id AND p.active
      JOIN public.insurance_provider AS o ON o.organization_id = p.organization_id AND o.id = p.provider_id AND o.active
      WHERE e.organization_id = ctx.tenant AND e.plan_id = plan AND e.professional_id = professional AND e.service_id = service AND e.active
    )
  ))
  AND slot.starts_at >= statement_timestamp() + make_interval(mins => ctx.notice)
  AND ((ctx.approval = 'automatic' AND plan IS NULL)
    OR slot.starts_at > vista_private.public_approval_deadline(ctx.tenant, statement_timestamp()))
$$;
REVOKE ALL ON FUNCTION vista_private.online_inventory(text, uuid, uuid, date, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION vista_private.public_slots(lookup text, professional uuid, service uuid, day date, plan uuid)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.starts_at, i.ends_at FROM vista_private.online_inventory(lookup, professional, service, day, plan) AS i
$$;

CREATE FUNCTION vista_private.record_nonaccount_appointment(
  target uuid, appointment uuid, kind text, operation text, before_start timestamptz, after_start timestamptz, correlation uuid
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.appointment_history (organization_id, appointment_id, actor_kind, action, previous_start, next_start)
    VALUES (target, appointment, kind, operation, before_start, after_start);
  INSERT INTO public.audit_event (organization_id, actor_kind, action, resource_id, correlation_id)
    VALUES (target, kind, 'appointment.' || operation, appointment, correlation);
  INSERT INTO public.outbox_event (organization_id, type, resource_id, correlation_id)
    VALUES (target, 'appointment.' || operation, appointment, correlation);
END
$$;
REVOKE ALL ON FUNCTION vista_private.record_nonaccount_appointment(uuid, uuid, text, text, timestamptz, timestamptz, uuid) FROM PUBLIC;

CREATE FUNCTION vista_private.book_public(
  lookup text, professional uuid, service uuid, day date, requested_start timestamptz, plan uuid,
  patient_name text, patient_phone text, patient_email text, operation_key uuid, token_hash text, correlation uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  ctx record;
  chosen record;
  patient uuid;
  updated public.appointment%ROWTYPE;
  terms public.insurance_eligibility%ROWTYPE;
  label text;
  pending boolean;
  deadline timestamptz;
BEGIN
  SELECT * INTO ctx FROM vista_private.public_context(lookup);
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || ctx.tenant, 0));
  SELECT * INTO ctx FROM vista_private.public_context(lookup);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO updated FROM public.appointment AS a
    WHERE a.organization_id = ctx.tenant AND a.creation_key = operation_key;
  IF FOUND THEN
    IF updated.manage_hash IS DISTINCT FROM token_hash THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('status', updated.status, 'startsAt', updated.starts_at, 'approvalDeadline', updated.approval_deadline);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('schedule:' || ctx.tenant || ':' || professional || ':' || extract(isodow FROM day)::integer, 0));
  SELECT * INTO chosen FROM vista_private.online_inventory(lookup, professional, service, day, plan) AS i WHERE i.starts_at = requested_start;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('professional-occupancy:' || chosen.user_id, 0));
  SELECT * INTO chosen FROM vista_private.online_inventory(lookup, professional, service, day, plan) AS i WHERE i.starts_at = requested_start;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF plan IS NOT NULL THEN
    SELECT e.* INTO terms FROM public.insurance_eligibility AS e WHERE e.organization_id = ctx.tenant
      AND e.plan_id = plan AND e.professional_id = professional AND e.service_id = service AND e.active;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  pending := ctx.approval = 'manual' OR plan IS NOT NULL;
  deadline := CASE WHEN pending THEN vista_private.public_approval_deadline(ctx.tenant, statement_timestamp()) END;
  SELECT s.name INTO label FROM public.clinic_service AS s WHERE s.organization_id = ctx.tenant AND s.id = service;
  INSERT INTO public.patient (organization_id, name, phone, email, creation_key)
    VALUES (ctx.tenant, patient_name, patient_phone, patient_email, gen_random_uuid()) RETURNING id INTO patient;
  INSERT INTO public.appointment (organization_id, patient_id, professional_id, professional_user_id, service_id, service_label,
    starts_at, ends_at, status, creation_key, approval_deadline, manage_hash, manage_expires_at,
    insurance_plan_id, insurance_amount_cents, insurance_expected_days)
  VALUES (ctx.tenant, patient, professional, chosen.user_id, service, label, chosen.starts_at, chosen.ends_at,
    CASE WHEN pending THEN 'pending'::public.appointment_lifecycle ELSE 'confirmed'::public.appointment_lifecycle END,
    operation_key, deadline, token_hash, chosen.ends_at + interval '7 days', plan, terms.amount_cents, terms.expected_days)
  RETURNING * INTO updated;
  PERFORM vista_private.record_nonaccount_appointment(ctx.tenant, updated.id, 'public',
    CASE WHEN pending THEN 'requested' ELSE 'booked' END, NULL, updated.starts_at, correlation);
  RETURN jsonb_build_object('status', updated.status, 'startsAt', updated.starts_at, 'approvalDeadline', updated.approval_deadline);
END
$$;

CREATE FUNCTION vista_private.public_reservation(token_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('clinic', o.name, 'service', a.service_label, 'timeZone', o.time_zone,
    'startsAt', a.starts_at, 'status', CASE
      WHEN a.status = 'pending' AND a.approval_deadline <= statement_timestamp() THEN 'expired'
      ELSE a.status::text END,
    'canCancel', a.status IN ('pending', 'confirmed')
      AND (a.status <> 'pending' OR a.approval_deadline > statement_timestamp())
      AND a.starts_at > statement_timestamp() + make_interval(hours => COALESCE(s.self_service_cutoff_hours, 48)))
  FROM public.appointment AS a JOIN public.organization AS o ON o.id = a.organization_id
  LEFT JOIN public.public_booking_settings AS s ON s.organization_id = a.organization_id
  WHERE a.manage_hash = token_hash AND a.manage_expires_at > statement_timestamp()
$$;

CREATE FUNCTION vista_private.cancel_public_reservation(token_hash text, correlation uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  current public.appointment%ROWTYPE;
  cutoff integer;
BEGIN
  SELECT a.* INTO current FROM public.appointment AS a WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp();
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || current.organization_id, 0));
  SELECT a.* INTO current FROM public.appointment AS a WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF current.status = 'cancelled' THEN RETURN true; END IF;
  SELECT s.self_service_cutoff_hours INTO cutoff FROM public.public_booking_settings AS s WHERE s.organization_id = current.organization_id;
  IF current.status NOT IN ('pending', 'confirmed')
    OR (current.status = 'pending' AND current.approval_deadline <= clock_timestamp())
    OR current.starts_at <= clock_timestamp() + make_interval(hours => COALESCE(cutoff, 48)) THEN RETURN false; END IF;
  UPDATE public.appointment SET status = 'cancelled' WHERE id = current.id;
  PERFORM vista_private.record_nonaccount_appointment(current.organization_id, current.id, 'public',
    'cancelled', current.starts_at, NULL, correlation);
  RETURN true;
END
$$;

CREATE FUNCTION vista_private.expire_public_reservations() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  expired record;
  total integer := 0;
BEGIN
  FOR expired IN
    UPDATE public.appointment SET status = 'expired'
    WHERE status = 'pending' AND approval_deadline <= clock_timestamp()
    RETURNING organization_id, id, starts_at
  LOOP
    PERFORM vista_private.record_nonaccount_appointment(expired.organization_id, expired.id, 'system',
      'expired', expired.starts_at, NULL, gen_random_uuid());
    total := total + 1;
  END LOOP;
  RETURN total;
END
$$;

REVOKE ALL ON FUNCTION vista_private.public_catalog(text), vista_private.public_slots(text, uuid, uuid, date, uuid),
  vista_private.book_public(text, uuid, uuid, date, timestamptz, uuid, text, text, text, uuid, text, uuid),
  vista_private.public_reservation(text), vista_private.cancel_public_reservation(text, uuid),
  vista_private.expire_public_reservations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.public_catalog(text), vista_private.public_slots(text, uuid, uuid, date, uuid),
  vista_private.book_public(text, uuid, uuid, date, timestamptz, uuid, text, text, text, uuid, text, uuid),
  vista_private.public_reservation(text), vista_private.cancel_public_reservation(text, uuid) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.expire_public_reservations() TO vista_worker;

ALTER TABLE clinic_service ADD COLUMN scheduling_policy jsonb, ADD COLUMN scheduling_policy_version integer NOT NULL DEFAULT 0;
ALTER TABLE appointment
  ADD COLUMN booking_origin text NOT NULL DEFAULT 'administrative',
  ADD COLUMN pending_reason text,
  ADD COLUMN hold_expires_at timestamptz,
  ADD COLUMN scheduling_policy_version integer,
  ADD COLUMN booking_price_cents integer,
  ADD COLUMN booking_deposit_cents integer,
  ADD COLUMN booking_time_zone text,
  ADD COLUMN hold_session_hash text,
  ADD COLUMN hold_network_hash text,
  ADD COLUMN hold_request_hash text,
  ADD COLUMN hold_confirmed_at timestamptz;

UPDATE appointment SET booking_origin = 'web' WHERE manage_hash IS NOT NULL;
UPDATE appointment SET pending_reason = 'manual_approval' WHERE status = 'pending';
ALTER TABLE appointment DROP CONSTRAINT appointment_management;
ALTER TABLE appointment
  ADD CONSTRAINT appointment_management CHECK (
    (manage_hash IS NULL) = (manage_expires_at IS NULL)
    AND (status <> 'pending' OR pending_reason IS NOT NULL)
    AND (pending_reason IS DISTINCT FROM 'manual_approval' OR approval_deadline IS NOT NULL)
    AND (pending_reason IS DISTINCT FROM 'payment_hold' OR approval_deadline IS NULL)
  ),
  ADD CONSTRAINT appointment_commercial_terms CHECK (
    booking_origin IN ('web','whatsapp','administrative')
    AND (pending_reason IS NULL OR pending_reason IN ('manual_approval','payment_hold'))
    AND (pending_reason IS NOT DISTINCT FROM 'payment_hold') = (hold_expires_at IS NOT NULL)
    AND (pending_reason IS NOT DISTINCT FROM 'payment_hold') = (hold_session_hash IS NOT NULL)
    AND (hold_session_hash IS NULL) = (hold_request_hash IS NULL)
    AND (hold_session_hash IS NULL) = (hold_network_hash IS NULL)
    AND (hold_confirmed_at IS NULL OR (hold_expires_at IS NOT NULL AND hold_confirmed_at < hold_expires_at))
    AND (pending_reason IS DISTINCT FROM 'payment_hold' OR (
      booking_origin IN ('web','whatsapp') AND scheduling_policy_version IS NOT NULL
      AND booking_deposit_cents IS NOT NULL AND booking_deposit_cents > 0
      AND booking_time_zone IS NOT NULL AND hold_expires_at <= starts_at
      AND insurance_plan_id IS NULL AND (status <> 'confirmed' OR hold_confirmed_at IS NOT NULL)
    ))
    AND (booking_deposit_cents IS NULL OR (booking_deposit_cents BETWEEN 0 AND 10000000
      AND (booking_price_cents IS NULL OR booking_deposit_cents <= booking_price_cents)))
  );
CREATE INDEX appointment_hold_expiry ON appointment (hold_expires_at, id)
  WHERE status = 'pending' AND pending_reason = 'payment_hold';
CREATE INDEX appointment_hold_professional ON appointment (professional_user_id, hold_expires_at)
  WHERE status = 'pending' AND pending_reason = 'payment_hold';
CREATE INDEX appointment_hold_limits ON appointment (organization_id, hold_expires_at)
  WHERE status = 'pending' AND pending_reason = 'payment_hold';

CREATE FUNCTION vista_private.scheduling_deposit(price integer, policy jsonb) RETURNS integer
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE
  amount integer;
  mode text;
  deposit integer;
BEGIN
  IF policy IS NULL THEN RETURN 0; END IF;
  IF jsonb_typeof(policy) IS DISTINCT FROM 'object'
    OR jsonb_typeof(policy->'automatic') IS DISTINCT FROM 'boolean'
    OR jsonb_typeof(policy->'requiresEvaluation') IS DISTINCT FROM 'boolean'
    OR jsonb_typeof(policy->'allowUnknownTotal') IS DISTINCT FROM 'boolean'
    OR NOT coalesce(policy->>'holdMinutes' ~ '^[0-9]{1,2}$', false)
    OR NOT coalesce(policy->>'depositValue' ~ '^[0-9]{1,8}$', false)
    OR (policy->>'holdMinutes')::integer NOT BETWEEN 5 AND 60
    OR jsonb_typeof(policy->'holdMinutes') IS DISTINCT FROM 'number'
    OR jsonb_typeof(policy->'depositValue') IS DISTINCT FROM 'number'
    OR NOT coalesce(policy->>'depositMode' IN ('none','fixed','percentage'), false) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'scheduling_policy_invalid', MESSAGE = 'Invalid scheduling policy';
  END IF;
  amount := (policy->>'depositValue')::integer;
  mode := policy->>'depositMode';
  IF (mode = 'none' AND amount <> 0)
    OR (mode = 'percentage' AND (price IS NULL OR amount > 10000))
    OR (mode = 'fixed' AND (amount > 10000000 OR
      (amount > 0 AND price IS NULL AND policy->>'allowUnknownTotal' <> 'true') OR amount > price)) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'scheduling_policy_invalid', MESSAGE = 'Invalid scheduling deposit';
  END IF;
  deposit := CASE mode WHEN 'percentage' THEN ((price::bigint * amount + 5000) / 10000)::integer
    WHEN 'fixed' THEN amount ELSE 0 END;
  RETURN deposit;
END
$$;

CREATE FUNCTION vista_private.version_scheduling_policy() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM vista_private.scheduling_deposit(NEW.price_cents, NEW.scheduling_policy);
  IF TG_OP = 'INSERT' THEN
    NEW.scheduling_policy_version := CASE WHEN NEW.scheduling_policy IS NULL THEN 0 ELSE 1 END;
  ELSIF (NEW.scheduling_policy, NEW.price_cents, NEW.duration_minutes) IS DISTINCT FROM
        (OLD.scheduling_policy, OLD.price_cents, OLD.duration_minutes) THEN
    NEW.scheduling_policy_version := OLD.scheduling_policy_version + 1;
  ELSE
    NEW.scheduling_policy_version := OLD.scheduling_policy_version;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER version_scheduling_policy BEFORE INSERT OR UPDATE ON clinic_service
  FOR EACH ROW EXECUTE FUNCTION vista_private.version_scheduling_policy();

CREATE FUNCTION vista_private.expire_scheduling_holds(professional uuid DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  expired record;
  total integer := 0;
  cutoff timestamptz := clock_timestamp();
BEGIN
  FOR expired IN
    WITH due AS (
      SELECT a.id FROM public.appointment a
      WHERE a.status = 'pending' AND a.pending_reason = 'payment_hold'
        AND a.hold_expires_at <= cutoff AND (professional IS NULL OR a.professional_user_id = professional)
      ORDER BY a.hold_expires_at, a.id LIMIT 200 FOR UPDATE SKIP LOCKED
    )
    UPDATE public.appointment a SET status = 'expired' FROM due WHERE a.id = due.id
    RETURNING a.organization_id, a.id, a.starts_at
  LOOP
    PERFORM vista_private.record_nonaccount_appointment(expired.organization_id, expired.id, 'system',
      'expired', expired.starts_at, NULL, gen_random_uuid());
    total := total + 1;
  END LOOP;
  RETURN total;
END
$$;

CREATE FUNCTION vista_private.guard_appointment_scheduling() RETURNS trigger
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
CREATE TRIGGER appointment_commercial_guard BEFORE INSERT OR UPDATE ON appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.guard_appointment_scheduling();

CREATE FUNCTION vista_private.apply_appointment_scheduling() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  procedure_config public.clinic_service%ROWTYPE;
  deposit integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT s.* INTO STRICT procedure_config FROM public.clinic_service s
      WHERE (s.organization_id,s.id) = (NEW.organization_id,NEW.service_id) FOR SHARE;
    deposit := vista_private.scheduling_deposit(procedure_config.price_cents, procedure_config.scheduling_policy);
    IF NEW.booking_origin IN ('web','whatsapp') AND
      (procedure_config.scheduling_policy->>'automatic' = 'false' OR procedure_config.scheduling_policy->>'requiresEvaluation' = 'true') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_requires_review', MESSAGE = 'Staff scheduling required';
    END IF;
    IF deposit > 0 AND NEW.pending_reason IS DISTINCT FROM 'payment_hold' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_requires_deposit', MESSAGE = 'Commercial hold required';
    END IF;
    IF NEW.pending_reason = 'payment_hold' AND (deposit <= 0 OR NEW.status <> 'pending') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_requires_deposit', MESSAGE = 'No commercial hold available';
    END IF;
    IF NEW.status = 'pending' AND NEW.pending_reason IS NULL THEN NEW.pending_reason := 'manual_approval'; END IF;
    IF procedure_config.scheduling_policy IS NOT NULL THEN
      NEW.scheduling_policy_version := procedure_config.scheduling_policy_version;
      NEW.booking_price_cents := procedure_config.price_cents;
      NEW.booking_deposit_cents := deposit;
      SELECT time_zone INTO NEW.booking_time_zone FROM public.organization WHERE id = NEW.organization_id;
    END IF;
  END IF;
  IF NEW.status IN ('pending','confirmed') AND
      (TG_OP = 'INSERT' OR (NEW.starts_at, NEW.ends_at) IS DISTINCT FROM (OLD.starts_at, OLD.ends_at)) THEN
    PERFORM vista_private.expire_scheduling_holds(NEW.professional_user_id);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER appointment_commercial_policy BEFORE INSERT OR UPDATE OF starts_at, ends_at ON appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.apply_appointment_scheduling();

REVOKE ALL ON FUNCTION vista_private.scheduling_deposit(integer,jsonb),
  vista_private.version_scheduling_policy(), vista_private.guard_appointment_scheduling(),
  vista_private.apply_appointment_scheduling(), vista_private.expire_scheduling_holds(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.scheduling_deposit(integer,jsonb) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.expire_scheduling_holds(uuid) TO vista_worker;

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
        AND (a.pending_reason IS DISTINCT FROM 'payment_hold' OR a.status = 'confirmed' OR a.hold_expires_at > statement_timestamp())
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tsrange(a.starts_at AT TIME ZONE 'UTC', (a.ends_at AT TIME ZONE 'UTC') + make_interval(mins => a.buffer_minutes), '[)')
          && tsrange(slot.start_time AT TIME ZONE 'UTC', (slot.start_time AT TIME ZONE 'UTC') + b.duration + b.buffer, '[)')
    ))
  ORDER BY slot.start_time
$$;

CREATE OR REPLACE FUNCTION vista_private.reception_rows(target uuid, day date) RETURNS TABLE (
  id uuid, patient text, professional text, service text, starts_at timestamptz,
  arrival timestamptz, opened timestamptz, stopped timestamptz, stage text, own_booked boolean, medical boolean, insured boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.id, p.name, u.name, a.service_label, a.starts_at, c.arrived_at, e.started_at, e.completed_at,
    CASE
      WHEN a.status = 'pending' AND a.pending_reason = 'payment_hold' THEN
        CASE WHEN a.hold_expires_at <= statement_timestamp() THEN 'expired' ELSE 'payment_hold' END
      WHEN a.status <> 'confirmed' THEN a.status::text
      WHEN n.appointment_id IS NOT NULL THEN 'no_show'
      WHEN e.completed_at IS NOT NULL THEN 'completed'
      WHEN e.started_at IS NOT NULL THEN 'in_service'
      WHEN c.arrived_at IS NOT NULL THEN 'waiting'
      ELSE 'expected'
    END,
    a.professional_user_id = vista_private.actor_id(), specialty.key = 'medicina', a.insurance_plan_id IS NOT NULL
  FROM public.appointment AS a JOIN public.organization AS o ON o.id = a.organization_id
  JOIN public.patient AS p ON p.organization_id = a.organization_id AND p.id = a.patient_id
  JOIN public.auth_user AS u ON u.id = a.professional_user_id
  JOIN public.clinic_service AS service ON service.organization_id = a.organization_id AND service.id = a.service_id
  JOIN public.clinic_specialty AS specialty ON specialty.organization_id = service.organization_id AND specialty.id = service.specialty_id
  LEFT JOIN public.reception_check_in AS c ON c.organization_id = a.organization_id AND c.appointment_id = a.id
  LEFT JOIN public.reception_no_show AS n ON n.organization_id = a.organization_id AND n.appointment_id = a.id
  LEFT JOIN public.administrative_encounter AS e ON e.organization_id = a.organization_id AND e.appointment_id = a.id
  WHERE a.organization_id = target AND
    (vista_private.reception_access(target, 'reception.view')
      OR (vista_private.reception_access(target, 'encounter.own') AND a.professional_user_id = vista_private.actor_id()))
    AND a.starts_at >= (day::timestamp AT TIME ZONE o.time_zone)
    AND a.starts_at < ((day + 1)::timestamp AT TIME ZONE o.time_zone)
  ORDER BY a.starts_at, c.arrived_at, a.id
$$;

CREATE FUNCTION vista_private.book_public_core(
  lookup text, professional uuid, service uuid, day date, requested_start timestamptz, plan uuid,
  patient_name text, patient_phone text, patient_email text, operation_key uuid, token_hash text, correlation uuid,
  origin text, session_hash text, network_hash text, request_hash text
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
  hold_deadline timestamptz;
  tenant_id uuid;
  procedure_config public.clinic_service%ROWTYPE;
  deposit integer;
  decision_at timestamptz;
  tenant_holds integer;
  session_holds integer;
  network_holds integer;
BEGIN
  SELECT id INTO tenant_id FROM public.organization WHERE slug = lookup;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || tenant_id, 0));
  SELECT * INTO updated FROM public.appointment AS a
    WHERE a.organization_id = tenant_id AND a.creation_key = operation_key;
  IF FOUND THEN
    IF session_hash IS NOT NULL AND updated.hold_session_hash = session_hash THEN
      IF updated.hold_request_hash IS DISTINCT FROM request_hash THEN
        RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_idempotency_conflict', MESSAGE = 'Idempotency conflict';
      END IF;
      RETURN jsonb_build_object('replayed', true);
    END IF;
    IF updated.manage_hash IS DISTINCT FROM token_hash THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('status', updated.status, 'startsAt', updated.starts_at, 'approvalDeadline', updated.approval_deadline);
  END IF;

  SELECT * INTO ctx FROM vista_private.public_context(lookup);
  IF NOT FOUND OR ctx.tenant <> tenant_id THEN RETURN NULL; END IF;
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
  SELECT s.* INTO procedure_config FROM public.clinic_service AS s
    WHERE s.organization_id = ctx.tenant AND s.id = service FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  label := procedure_config.name;
  deposit := vista_private.scheduling_deposit(procedure_config.price_cents, procedure_config.scheduling_policy);
  decision_at := clock_timestamp();
  IF chosen.starts_at < decision_at + make_interval(mins => ctx.notice) OR chosen.starts_at <= decision_at THEN RETURN NULL; END IF;
  IF session_hash IS NOT NULL THEN
    IF plan IS NOT NULL OR ctx.approval <> 'automatic' OR deposit <= 0 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_hold_unavailable', MESSAGE = 'Hold unavailable';
    END IF;
    SELECT count(*), count(*) FILTER (WHERE a.hold_session_hash = session_hash),
      count(*) FILTER (WHERE a.hold_network_hash = network_hash)
      INTO tenant_holds, session_holds, network_holds
    FROM public.appointment a WHERE a.organization_id = ctx.tenant AND a.status = 'pending'
      AND a.pending_reason = 'payment_hold' AND a.hold_expires_at > decision_at;
    IF tenant_holds >= 50 OR session_holds >= 3 OR network_holds >= 5 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_hold_limit', MESSAGE = 'Hold limit';
    END IF;
    hold_deadline := least(chosen.starts_at,
      decision_at + make_interval(mins => (procedure_config.scheduling_policy->>'holdMinutes')::integer));
  END IF;
  pending := hold_deadline IS NOT NULL OR ctx.approval = 'manual' OR plan IS NOT NULL;
  IF pending AND hold_deadline IS NULL THEN
    deadline := vista_private.public_approval_deadline(ctx.tenant, decision_at);
    IF deadline IS NULL OR chosen.starts_at <= deadline THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO public.patient (organization_id, name, phone, email, creation_key)
    VALUES (ctx.tenant, patient_name, patient_phone, patient_email, gen_random_uuid()) RETURNING id INTO patient;
  INSERT INTO public.appointment (organization_id, patient_id, professional_id, professional_user_id, service_id, service_label,
    starts_at, ends_at, status, creation_key, approval_deadline, manage_hash, manage_expires_at,
    insurance_plan_id, insurance_amount_cents, insurance_expected_days,
    booking_origin, pending_reason, hold_expires_at, hold_session_hash, hold_network_hash, hold_request_hash)
  VALUES (ctx.tenant, patient, professional, chosen.user_id, service, label, chosen.starts_at, chosen.ends_at,
    CASE WHEN pending THEN 'pending'::public.appointment_lifecycle ELSE 'confirmed'::public.appointment_lifecycle END,
    operation_key, deadline, token_hash, chosen.ends_at + interval '7 days', plan, terms.amount_cents, terms.expected_days,
    origin, CASE WHEN hold_deadline IS NOT NULL THEN 'payment_hold' WHEN pending THEN 'manual_approval' END,
    hold_deadline, session_hash, network_hash, request_hash)
  RETURNING * INTO updated;
  PERFORM vista_private.record_nonaccount_appointment(ctx.tenant, updated.id, 'public',
    CASE WHEN pending THEN 'requested' ELSE 'booked' END, NULL, updated.starts_at, correlation);
  IF session_hash IS NOT NULL THEN RETURN jsonb_build_object('replayed', false); END IF;
  RETURN jsonb_build_object('status', updated.status, 'startsAt', updated.starts_at, 'approvalDeadline', updated.approval_deadline);
END
$$;

CREATE OR REPLACE FUNCTION vista_private.book_public(
  lookup text, professional uuid, service uuid, day date, requested_start timestamptz, plan uuid,
  patient_name text, patient_phone text, patient_email text, operation_key uuid, token_hash text, correlation uuid
) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.book_public_core(lookup, professional, service, day, requested_start, plan,
    patient_name, patient_phone, patient_email, operation_key, token_hash, correlation, 'web', NULL, NULL, NULL)
$$;

CREATE FUNCTION vista_private.book_scheduling_hold(
  lookup text, professional uuid, service uuid, day date, requested_start timestamptz,
  patient_name text, patient_phone text, patient_email text, operation_key uuid, token_hash text, correlation uuid,
  origin text, session_hash text, network_hash text, request_hash text
) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.book_public_core(lookup, professional, service, day, requested_start, NULL,
    patient_name, patient_phone, patient_email, operation_key, token_hash, correlation, origin, session_hash, network_hash, request_hash)
  WHERE origin IN ('web','whatsapp') AND session_hash ~ '^[0-9a-f]{64}$'
    AND network_hash ~ '^[0-9a-f]{64}$' AND request_hash ~ '^[0-9a-f]{64}$' AND token_hash ~ '^[0-9a-f]{64}$'
$$;

CREATE FUNCTION vista_private.scheduling_hold_view(token_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', a.id, 'status', CASE WHEN a.status = 'pending' AND a.hold_expires_at <= statement_timestamp()
    THEN 'expired' ELSE a.status::text END, 'reason', a.pending_reason,
    'startsAt', a.starts_at, 'endsAt', a.ends_at, 'holdExpiresAt', a.hold_expires_at,
    'timeZone', a.booking_time_zone, 'priceCents', a.booking_price_cents, 'depositCents', a.booking_deposit_cents,
    'policyVersion', a.scheduling_policy_version, 'currency', 'BRL')
  FROM public.appointment a WHERE a.manage_hash = token_hash AND a.manage_expires_at > statement_timestamp()
    AND a.pending_reason = 'payment_hold'
$$;

CREATE FUNCTION vista_private.change_scheduling_hold(token_hash text, correlation uuid, requested_day date, desired timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  selected record;
  lookup text;
BEGIN
  SELECT * INTO booked FROM public.appointment a WHERE a.manage_hash = token_hash AND a.pending_reason = 'payment_hold'
    AND a.manage_expires_at > clock_timestamp();
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || booked.organization_id, 0));
  IF desired IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule:' || booked.organization_id || ':' ||
      booked.professional_id || ':' || extract(isodow FROM requested_day)::integer, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('professional-occupancy:' || booked.professional_user_id, 0));
  END IF;
  SELECT * INTO booked FROM public.appointment a WHERE a.id = booked.id AND a.manage_hash = token_hash
    AND a.manage_expires_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF booked.status = 'cancelled' AND desired IS NULL THEN RETURN true; END IF;
  IF booked.status <> 'pending' OR clock_timestamp() >= booked.hold_expires_at THEN RETURN false; END IF;
  IF desired IS NULL THEN
    UPDATE public.appointment SET status = 'cancelled' WHERE id = booked.id;
    PERFORM vista_private.record_nonaccount_appointment(booked.organization_id, booked.id, 'public',
      'cancelled', booked.starts_at, NULL, correlation);
    RETURN true;
  END IF;
  IF booked.starts_at = desired THEN RETURN true; END IF;
  SELECT o.slug INTO lookup FROM public.organization o JOIN public.clinic_service s ON s.organization_id = o.id
    WHERE o.id = booked.organization_id AND s.id = booked.service_id AND o.time_zone = booked.booking_time_zone
      AND s.scheduling_policy_version = booked.scheduling_policy_version
      AND s.scheduling_policy->>'automatic' = 'true' AND s.scheduling_policy->>'requiresEvaluation' = 'false'
    FOR SHARE OF s;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT i.starts_at, i.ends_at INTO selected
  FROM vista_private.online_inventory(lookup, booked.professional_id, booked.service_id, requested_day, NULL, booked.id) i
  JOIN public.clinic_settings c ON c.organization_id = booked.organization_id AND c.buffer_minutes = booked.buffer_minutes
  JOIN vista_private.public_context(lookup) ctx ON ctx.tenant = booked.organization_id AND ctx.approval = 'automatic'
  WHERE i.starts_at = desired AND i.ends_at - i.starts_at = booked.ends_at - booked.starts_at
    AND i.starts_at >= clock_timestamp() + make_interval(mins => ctx.notice);
  IF NOT FOUND OR desired <= clock_timestamp() OR desired < booked.hold_expires_at THEN RETURN false; END IF;
  UPDATE public.appointment SET starts_at = selected.starts_at, ends_at = selected.ends_at WHERE id = booked.id;
  PERFORM vista_private.record_nonaccount_appointment(booked.organization_id, booked.id, 'public',
    'rescheduled', booked.starts_at, selected.starts_at, correlation);
  RETURN true;
END
$$;

-- Only the migration role can exercise this transition in Phase 01.
CREATE FUNCTION vista_private.confirm_verified_scheduling_hold(target uuid, booking uuid, correlation uuid)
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
  IF booked.status <> 'pending' OR verified_at >= booked.hold_expires_at
    OR NOT vista_private.has_active_vista_saude(target) THEN RETURN false; END IF;
  UPDATE public.appointment SET status = 'confirmed', hold_confirmed_at = verified_at WHERE id = booking;
  PERFORM vista_private.record_nonaccount_appointment(target, booking, 'system', 'approved', booked.starts_at, booked.starts_at, correlation);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION vista_private.book_public_core(text,uuid,uuid,date,timestamptz,uuid,text,text,text,uuid,text,uuid,text,text,text,text),
  vista_private.book_scheduling_hold(text,uuid,uuid,date,timestamptz,text,text,text,uuid,text,uuid,text,text,text,text),
  vista_private.scheduling_hold_view(text), vista_private.change_scheduling_hold(text,uuid,date,timestamptz),
  vista_private.confirm_verified_scheduling_hold(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.book_scheduling_hold(text,uuid,uuid,date,timestamptz,text,text,text,uuid,text,uuid,text,text,text,text),
  vista_private.scheduling_hold_view(text), vista_private.change_scheduling_hold(text,uuid,date,timestamptz) TO vista_app;

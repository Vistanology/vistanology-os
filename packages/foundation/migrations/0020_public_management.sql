CREATE OR REPLACE FUNCTION vista_private.public_approval_deadline(target uuid, requested_at timestamptz)
RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  zone text;
  opens time;
  closes time;
  working_day date;
  start_window timestamptz;
  end_window timestamptz;
  remaining interval;
BEGIN
  SELECT o.time_zone, c.opens_at, c.closes_at, make_interval(mins => s.approval_work_minutes)
    INTO zone, opens, closes, remaining
  FROM public.organization AS o JOIN public.clinic_settings AS c ON c.organization_id = o.id
  JOIN public.public_booking_settings AS s ON s.organization_id = o.id WHERE o.id = target;
  IF NOT FOUND THEN RETURN NULL; END IF;
  working_day := (requested_at AT TIME ZONE zone)::date;
  FOR i IN 0..14 LOOP
    IF extract(isodow FROM working_day) <= 5 AND NOT EXISTS (
      SELECT FROM public.schedule_block AS b WHERE b.organization_id = target AND b.day = working_day AND b.professional_id IS NULL
    ) THEN
      start_window := greatest(requested_at, (working_day + opens) AT TIME ZONE zone);
      end_window := (working_day + closes) AT TIME ZONE zone;
      IF end_window > start_window THEN
        IF end_window - start_window >= remaining THEN RETURN start_window + remaining; END IF;
        remaining := remaining - (end_window - start_window);
      END IF;
    END IF;
    working_day := working_day + 1;
  END LOOP;
  RETURN NULL;
END
$$;

CREATE FUNCTION vista_private.managed_slot_options(token_hash text, requested_day date)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT available.starts_at, available.ends_at
  FROM public.appointment AS a
  JOIN public.organization AS o ON o.id = a.organization_id
  JOIN public.public_booking_settings AS settings ON settings.organization_id = o.id
  CROSS JOIN LATERAL vista_private.online_inventory(o.slug, a.professional_id, a.service_id, requested_day, a.insurance_plan_id, a.id) AS available
  WHERE a.manage_hash = token_hash AND a.manage_expires_at > statement_timestamp()
    AND a.status IN ('pending', 'confirmed') AND (a.status <> 'pending' OR a.approval_deadline > statement_timestamp())
    AND a.starts_at > statement_timestamp() + make_interval(hours => settings.self_service_cutoff_hours)
    AND available.starts_at <> a.starts_at
$$;

CREATE FUNCTION vista_private.move_public_reservation(token_hash text, requested_day date, desired timestamptz, correlation uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  selected record;
  lookup text;
  cutoff integer;
BEGIN
  SELECT a.* INTO booked FROM public.appointment AS a WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp();
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || booked.organization_id, 0));
  SELECT a.* INTO booked FROM public.appointment AS a WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF booked.status NOT IN ('pending', 'confirmed') OR (booked.status = 'pending' AND booked.approval_deadline <= clock_timestamp()) THEN RETURN false; END IF;
  IF booked.starts_at = desired THEN RETURN true; END IF;

  SELECT o.slug, s.self_service_cutoff_hours INTO lookup, cutoff
  FROM public.organization AS o JOIN public.public_booking_settings AS s ON s.organization_id = o.id
  WHERE o.id = booked.organization_id AND s.active;
  IF NOT FOUND OR booked.starts_at <= clock_timestamp() + make_interval(hours => cutoff) THEN RETURN false; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('schedule:' || booked.organization_id || ':' || booked.professional_id || ':' || extract(isodow FROM requested_day)::integer, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('professional-occupancy:' || booked.professional_user_id, 0));
  SELECT i.starts_at, i.ends_at INTO selected
  FROM vista_private.online_inventory(lookup, booked.professional_id, booked.service_id, requested_day, booked.insurance_plan_id, booked.id) AS i
  WHERE i.starts_at = desired;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.appointment SET starts_at = selected.starts_at, ends_at = selected.ends_at,
    manage_expires_at = selected.ends_at + interval '7 days'
  WHERE id = booked.id;
  PERFORM vista_private.record_nonaccount_appointment(booked.organization_id, booked.id, 'public', 'rescheduled',
    booked.starts_at, selected.starts_at, correlation);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION vista_private.managed_slot_options(text, date),
  vista_private.move_public_reservation(text, date, timestamptz, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.managed_slot_options(text, date),
  vista_private.move_public_reservation(text, date, timestamptz, uuid) TO vista_app;

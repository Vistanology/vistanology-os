ALTER TABLE clinic_schedule_window ADD CONSTRAINT window_date_selection CHECK (num_nonnulls(day, weekday) = 1);
ALTER TABLE clinic_schedule_window ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_schedule_window FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance ON clinic_schedule_window TO vista_migrate USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON clinic_schedule_window TO vista_app;
CREATE POLICY schedule_window_read ON clinic_schedule_window FOR SELECT TO vista_app
  USING (vista_private.can_manage_appointments(organization_id) OR vista_private.can_configure_clinic(organization_id));
CREATE POLICY schedule_window_write ON clinic_schedule_window TO vista_app
  USING (vista_private.can_configure_clinic(organization_id))
  WITH CHECK (vista_private.can_configure_clinic(organization_id));

CREATE FUNCTION vista_private.appointment_buffer_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (NEW.starts_at, NEW.ends_at) IS DISTINCT FROM (OLD.starts_at, OLD.ends_at) THEN
    SELECT c.buffer_minutes INTO NEW.buffer_minutes FROM public.clinic_settings c WHERE c.organization_id = NEW.organization_id;
    NEW.buffer_minutes := coalesce(NEW.buffer_minutes, 0);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION vista_private.appointment_buffer_snapshot() FROM PUBLIC;
CREATE TRIGGER appointment_buffer_snapshot BEFORE INSERT OR UPDATE OF starts_at, ends_at ON appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.appointment_buffer_snapshot();

ALTER TABLE appointment DROP CONSTRAINT appointment_no_professional_overlap;
ALTER TABLE appointment ADD CONSTRAINT appointment_no_professional_overlap EXCLUDE USING gist (
  professional_user_id WITH =, tsrange(starts_at AT TIME ZONE 'UTC',
    (ends_at AT TIME ZONE 'UTC') + make_interval(mins => buffer_minutes), '[)') WITH &&
) WHERE (status IN ('pending', 'confirmed'));

CREATE OR REPLACE FUNCTION vista_private.raw_slot_inventory(
  target uuid, professional uuid, service uuid, local_day date, ignored_appointment uuid, include_occupied boolean
) RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT slot.start_time, slot.start_time + b.duration, b.user_id
  FROM (
    SELECT m.user_id, o.time_zone, make_interval(mins => s.duration_minutes) AS duration,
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
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tsrange(a.starts_at AT TIME ZONE 'UTC', (a.ends_at AT TIME ZONE 'UTC') + make_interval(mins => a.buffer_minutes), '[)')
          && tsrange(slot.start_time AT TIME ZONE 'UTC', (slot.start_time AT TIME ZONE 'UTC') + b.duration + b.buffer, '[)')
    ))
  ORDER BY slot.start_time
$$;

CREATE FUNCTION vista_private.schedule_window_fits(target uuid, professional uuid, civil_day date, weekly_day integer,
  start_time time, end_time time, rule_type text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.can_configure_clinic(target) AND NOT EXISTS (
    SELECT FROM public.appointment a JOIN public.organization o ON o.id = a.organization_id
    WHERE a.organization_id = target AND (professional IS NULL OR a.professional_id = professional)
      AND a.status IN ('pending','confirmed') AND a.starts_at > statement_timestamp()
      AND ((a.starts_at AT TIME ZONE o.time_zone)::date = civil_day
        OR extract(isodow FROM a.starts_at AT TIME ZONE o.time_zone) = weekly_day)
      AND CASE WHEN rule_type = 'hours' THEN
        (a.starts_at AT TIME ZONE o.time_zone)::time < start_time OR (a.ends_at AT TIME ZONE o.time_zone)::time > end_time
        ELSE (a.starts_at AT TIME ZONE o.time_zone)::time < end_time AND (a.ends_at AT TIME ZONE o.time_zone)::time > start_time
      END
  )
$$;

CREATE FUNCTION vista_private.schedule_window_removable(target uuid, rule uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.can_configure_clinic(target) AND EXISTS (
    SELECT 1 FROM public.clinic_schedule_window w WHERE w.organization_id = target AND w.id = rule AND (
      w.type = 'block' OR NOT EXISTS (
        SELECT FROM public.appointment a JOIN public.organization o ON o.id = a.organization_id
        LEFT JOIN public.clinic_professional_hours h ON (h.organization_id,h.membership_id) = (a.organization_id,a.professional_id)
          AND h.weekday = extract(isodow FROM w.day)
        WHERE a.organization_id = target AND a.professional_id = w.professional_id
          AND a.status IN ('pending','confirmed') AND a.starts_at > statement_timestamp()
          AND (a.starts_at AT TIME ZONE o.time_zone)::date = w.day
          AND (h.weekday IS NULL OR (a.starts_at AT TIME ZONE o.time_zone)::time < h.opens_at
            OR (a.ends_at AT TIME ZONE o.time_zone)::time > h.closes_at)
      )
    )
  )
$$;

CREATE FUNCTION vista_private.save_clinic_identity(target uuid, name_value text, zone_value text, opens time, closes time)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT vista_private.can_configure_clinic(target) OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'organization.rename')
    OR NOT EXISTS (SELECT FROM pg_timezone_names WHERE name = zone_value) OR opens >= closes THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM public.appointment a JOIN public.organization o ON o.id = a.organization_id
    WHERE a.organization_id = target AND a.status IN ('pending','confirmed') AND a.starts_at > statement_timestamp()
      AND (zone_value <> o.time_zone OR (a.starts_at AT TIME ZONE zone_value)::time < opens OR (a.ends_at AT TIME ZONE zone_value)::time > closes)
  ) THEN RETURN false; END IF;
  UPDATE public.organization SET name = name_value, time_zone = zone_value WHERE id = target;
  RETURN FOUND;
END $$;

GRANT UPDATE (buffer_minutes, accent_color) ON clinic_settings TO vista_app;
REVOKE ALL ON FUNCTION vista_private.schedule_window_fits(uuid,uuid,date,integer,time,time,text),
  vista_private.schedule_window_removable(uuid,uuid), vista_private.save_clinic_identity(uuid,text,text,time,time) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.schedule_window_fits(uuid,uuid,date,integer,time,time,text),
  vista_private.schedule_window_removable(uuid,uuid), vista_private.save_clinic_identity(uuid,text,text,time,time) TO vista_app;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointment ADD CONSTRAINT appointment_no_professional_overlap EXCLUDE USING gist (
  professional_user_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&
) WHERE (status = 'confirmed');

CREATE FUNCTION vista_private.can_manage_appointments(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id()
    AND vista_private.has_active_vista_saude(target)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), 'appointment.manage')
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['appointment', 'appointment_history', 'professional_service', 'schedule_block'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO vista_app', table_name);
  END LOOP;
END $$;

GRANT UPDATE (starts_at, ends_at, status) ON appointment TO vista_app;
GRANT UPDATE (active) ON professional_service TO vista_app;
GRANT DELETE ON schedule_block TO vista_app;

CREATE POLICY appointment_scope ON appointment TO vista_app
  USING (vista_private.can_manage_appointments(organization_id))
  WITH CHECK (vista_private.can_manage_appointments(organization_id));
CREATE POLICY appointment_history_read ON appointment_history FOR SELECT TO vista_app
  USING (vista_private.can_manage_appointments(organization_id));
CREATE POLICY appointment_history_append ON appointment_history FOR INSERT TO vista_app WITH CHECK (
  actor_id = vista_private.actor_id() AND vista_private.can_manage_appointments(organization_id)
);

CREATE FUNCTION vista_private.can_configure_clinic(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id()
    AND vista_private.has_active_vista_saude(target)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), 'clinic.configure')
$$;
CREATE POLICY read_professional_services ON professional_service FOR SELECT TO vista_app USING (
  vista_private.can_manage_appointments(organization_id) OR vista_private.can_configure_clinic(organization_id)
);
CREATE POLICY configure_professional_services ON professional_service TO vista_app
  USING (vista_private.can_configure_clinic(organization_id)) WITH CHECK (vista_private.can_configure_clinic(organization_id));
CREATE POLICY read_schedule_blocks ON schedule_block FOR SELECT TO vista_app USING (
  vista_private.can_manage_appointments(organization_id) OR vista_private.can_configure_clinic(organization_id)
);
CREATE POLICY configure_schedule_blocks ON schedule_block TO vista_app
  USING (vista_private.can_configure_clinic(organization_id)) WITH CHECK (vista_private.can_configure_clinic(organization_id));

CREATE FUNCTION vista_private.available_appointment_slots(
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
      AND vista_private.can_manage_appointments(target)
      AND NOT EXISTS (
        SELECT FROM public.schedule_block AS b WHERE b.organization_id = target AND b.day = local_day
          AND (b.professional_id IS NULL OR b.professional_id = professional)
      )
  ) AS bounds
  CROSS JOIN LATERAL generate_series(bounds.opens, bounds.closes - bounds.duration, bounds.duration) AS slot(start_time)
  WHERE slot.start_time > statement_timestamp()
    AND NOT EXISTS (
      SELECT FROM public.appointment AS a WHERE a.professional_user_id = bounds.user_id AND a.status = 'confirmed'
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(slot.start_time, slot.start_time + bounds.duration, '[)')
    )
  ORDER BY slot.start_time
$$;

CREATE FUNCTION vista_private.appointments_conflict_with_hours(
  target uuid, member uuid, local_weekday integer, opens time, closes time
) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT FROM public.appointment AS a JOIN public.organization AS o ON o.id = a.organization_id
    WHERE a.organization_id = target AND a.professional_id = member AND a.status = 'confirmed'
      AND a.starts_at > statement_timestamp()
      AND extract(isodow FROM a.starts_at AT TIME ZONE o.time_zone) = local_weekday
      AND ((a.starts_at AT TIME ZONE o.time_zone)::time < opens OR (a.ends_at AT TIME ZONE o.time_zone)::time > closes)
  )
$$;

CREATE FUNCTION vista_private.can_shift_hours(target uuid, member uuid, local_weekday integer, opens time, closes time)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT (vista_private.can_review_schedule(target) OR vista_private.can_request_schedule(target, member))
    AND NOT vista_private.appointments_conflict_with_hours(target, member, local_weekday, opens, closes)
$$;

REVOKE ALL ON FUNCTION vista_private.available_appointment_slots(uuid, uuid, uuid, date, uuid),
  vista_private.can_shift_hours(uuid, uuid, integer, time, time) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.available_appointment_slots(uuid, uuid, uuid, date, uuid),
  vista_private.can_shift_hours(uuid, uuid, integer, time, time) TO vista_app;

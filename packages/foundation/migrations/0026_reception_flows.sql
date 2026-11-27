ALTER TABLE administrative_encounter ADD CONSTRAINT encounter_completion_actor
  CHECK ((completed_at IS NULL) = (completed_by IS NULL));

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['reception_check_in', 'reception_no_show', 'administrative_encounter', 'return_request', 'staff_notification'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END $$;
GRANT SELECT, UPDATE (booked_appointment_id) ON return_request TO vista_app;
GRANT SELECT, UPDATE (read_at) ON staff_notification TO vista_app;
CREATE POLICY return_scope ON return_request TO vista_app USING (vista_private.can_manage_appointments(organization_id))
  WITH CHECK (vista_private.can_manage_appointments(organization_id));
CREATE POLICY recipient_notification ON staff_notification TO vista_app USING (
  organization_id = vista_private.organization_id() AND user_id = vista_private.actor_id()
  AND vista_private.is_member(organization_id) AND vista_private.has_active_vista_saude(organization_id)
) WITH CHECK (
  organization_id = vista_private.organization_id() AND user_id = vista_private.actor_id()
  AND vista_private.is_member(organization_id) AND vista_private.has_active_vista_saude(organization_id)
);

CREATE FUNCTION vista_private.reception_access(target uuid, capability text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id() AND vista_private.has_active_vista_saude(target)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), capability)
$$;

CREATE FUNCTION vista_private.reception_rows(target uuid, day date) RETURNS TABLE (
  id uuid, patient text, professional text, service text, starts_at timestamptz,
  arrival timestamptz, opened timestamptz, stopped timestamptz, stage text, own_booked boolean, medical boolean, insured boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.id, p.name, u.name, a.service_label, a.starts_at, c.arrived_at, e.started_at, e.completed_at,
    CASE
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

CREATE FUNCTION vista_private.prevent_reception_booking_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status = 'confirmed'
    AND (NEW.status <> OLD.status OR NEW.starts_at <> OLD.starts_at OR NEW.ends_at <> OLD.ends_at)
    AND (EXISTS (
      SELECT FROM public.reception_check_in AS c WHERE c.organization_id = OLD.organization_id AND c.appointment_id = OLD.id
    ) OR EXISTS (
      SELECT FROM public.reception_no_show AS n WHERE n.organization_id = OLD.organization_id AND n.appointment_id = OLD.id
    )) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'reception_booking_in_progress',
      MESSAGE = 'A visita já possui registro de recepção.';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION vista_private.prevent_reception_booking_change() FROM PUBLIC;
CREATE TRIGGER preserve_booking_after_reception BEFORE UPDATE OF starts_at, ends_at, status ON appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.prevent_reception_booking_change();

CREATE FUNCTION vista_private.record_reception_action(
  booking public.appointment, action text, correlation uuid
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.audit_event (organization_id, actor_id, action, resource_id, correlation_id)
    VALUES (booking.organization_id, vista_private.actor_id(), action, booking.id, correlation);
  INSERT INTO public.outbox_event (organization_id, type, resource_id, correlation_id)
    VALUES (booking.organization_id, action, booking.id, correlation);
  IF action IN ('reception.arrived', 'reception.started', 'reception.completed') THEN
    INSERT INTO public.staff_notification (organization_id, user_id, appointment_id, event)
    SELECT booking.organization_id, m.user_id, booking.id, action
    FROM public.membership AS m WHERE m.organization_id = booking.organization_id AND m.status = 'active'
      AND m.user_id <> vista_private.actor_id()
      AND (
        (m.user_id = booking.professional_user_id AND vista_private.has_organization_permission(booking.organization_id, m.user_id, 'encounter.own'))
        OR vista_private.has_organization_permission(booking.organization_id, m.user_id, 'reception.view')
      );
  END IF;
END
$$;
REVOKE ALL ON FUNCTION vista_private.record_reception_action(public.appointment, text, uuid) FROM PUBLIC;

CREATE FUNCTION vista_private.reception_arrival(target uuid, booking_id uuid, absence boolean, correlation uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  clinic_zone text;
  changed uuid;
BEGIN
  IF NOT vista_private.reception_access(target, 'reception.check_in') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target, 0));
  SELECT * INTO booked FROM public.appointment AS a WHERE a.organization_id = target AND a.id = booking_id;
  IF NOT FOUND OR booked.status <> 'confirmed' THEN RETURN false; END IF;
  SELECT time_zone INTO clinic_zone FROM public.organization WHERE id = target;
  IF (booked.starts_at AT TIME ZONE clinic_zone)::date <> (clock_timestamp() AT TIME ZONE clinic_zone)::date THEN RETURN false; END IF;
  IF absence THEN
    IF booked.starts_at > clock_timestamp() OR EXISTS (
      SELECT FROM public.reception_check_in WHERE organization_id = target AND appointment_id = booking_id
    ) THEN RETURN false; END IF;
    INSERT INTO public.reception_no_show (organization_id, appointment_id, actor_id)
      VALUES (target, booking_id, vista_private.actor_id()) ON CONFLICT DO NOTHING RETURNING appointment_id INTO changed;
  ELSE
    IF EXISTS (SELECT FROM public.reception_no_show WHERE organization_id = target AND appointment_id = booking_id) THEN RETURN false; END IF;
    INSERT INTO public.reception_check_in (organization_id, appointment_id, actor_id)
      VALUES (target, booking_id, vista_private.actor_id()) ON CONFLICT DO NOTHING RETURNING appointment_id INTO changed;
  END IF;
  IF changed IS NOT NULL THEN
    UPDATE public.waitlist_entry SET status = 'cancelled'
      WHERE organization_id = target AND appointment_id = booking_id AND status = 'waiting';
    PERFORM vista_private.record_reception_action(booked, CASE WHEN absence THEN 'reception.no_show' ELSE 'reception.arrived' END, correlation);
  END IF;
  RETURN true;
END
$$;

CREATE FUNCTION vista_private.start_administrative_encounter(target uuid, booking_id uuid, correlation uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  changed uuid;
BEGIN
  IF NOT vista_private.reception_access(target, 'encounter.own') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target, 0));
  SELECT * INTO booked FROM public.appointment AS a WHERE a.organization_id = target AND a.id = booking_id;
  IF NOT FOUND OR booked.status <> 'confirmed' OR booked.professional_user_id <> vista_private.actor_id()
    OR NOT EXISTS (SELECT FROM public.reception_check_in WHERE organization_id = target AND appointment_id = booking_id) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('encounter:' || booked.professional_user_id, 0));
  IF EXISTS (SELECT FROM public.administrative_encounter AS e WHERE e.professional_user_id = booked.professional_user_id
    AND e.completed_at IS NULL AND e.appointment_id <> booking_id) THEN RETURN false; END IF;
  INSERT INTO public.administrative_encounter (organization_id, appointment_id, professional_user_id, started_by)
    VALUES (target, booking_id, booked.professional_user_id, vista_private.actor_id())
    ON CONFLICT (organization_id, appointment_id) DO NOTHING RETURNING appointment_id INTO changed;
  IF changed IS NOT NULL THEN
    PERFORM vista_private.record_reception_action(booked, 'reception.started', correlation);
  END IF;
  RETURN true;
END
$$;

CREATE FUNCTION vista_private.complete_administrative_encounter(
  target uuid, booking_id uuid, interval_unit text, span integer, explicit_day date, billing text,
  duration integer, exam_review boolean, correlation uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  encounter public.administrative_encounter%ROWTYPE;
  today date;
  recommendation date;
BEGIN
  IF NOT vista_private.reception_access(target, 'encounter.own') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target, 0));
  SELECT * INTO booked FROM public.appointment AS a WHERE a.organization_id = target AND a.id = booking_id;
  IF NOT FOUND OR booked.professional_user_id <> vista_private.actor_id() THEN RETURN false; END IF;
  SELECT * INTO encounter FROM public.administrative_encounter AS e WHERE e.organization_id = target AND e.appointment_id = booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF encounter.completed_at IS NOT NULL THEN RETURN true; END IF;
  IF interval_unit IS NOT NULL THEN
    SELECT (clock_timestamp() AT TIME ZONE time_zone)::date INTO today FROM public.organization WHERE id = target;
    recommendation := CASE interval_unit
      WHEN 'days' THEN today + span
      WHEN 'weeks' THEN today + 7 * span
      WHEN 'months' THEN (today + make_interval(months => span))::date
      WHEN 'date' THEN explicit_day END;
    IF recommendation IS NULL OR recommendation < today OR (billing = 'insurance' AND booked.insurance_plan_id IS NULL)
      OR (exam_review AND NOT EXISTS (
        SELECT FROM public.clinic_service AS service JOIN public.clinic_specialty AS specialty
          ON specialty.organization_id = service.organization_id AND specialty.id = service.specialty_id
        WHERE service.organization_id = target AND service.id = booked.service_id AND specialty.key = 'medicina'
      )) THEN RETURN false; END IF;
  END IF;

  UPDATE public.administrative_encounter SET completed_at = clock_timestamp(), completed_by = vista_private.actor_id()
  WHERE organization_id = target AND appointment_id = booking_id;
  IF interval_unit IS NOT NULL THEN
    INSERT INTO public.return_request (organization_id, encounter_appointment_id, target_date, billing, suggested_minutes, exam_review)
      VALUES (target, booking_id, recommendation, billing, duration, exam_review);
  END IF;
  PERFORM vista_private.record_reception_action(booked, 'reception.completed', correlation);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION vista_private.reception_rows(uuid, date), vista_private.reception_arrival(uuid, uuid, boolean, uuid),
  vista_private.start_administrative_encounter(uuid, uuid, uuid),
  vista_private.complete_administrative_encounter(uuid, uuid, text, integer, date, text, integer, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.reception_rows(uuid, date), vista_private.reception_arrival(uuid, uuid, boolean, uuid),
  vista_private.start_administrative_encounter(uuid, uuid, uuid),
  vista_private.complete_administrative_encounter(uuid, uuid, text, integer, date, text, integer, boolean, uuid) TO vista_app;

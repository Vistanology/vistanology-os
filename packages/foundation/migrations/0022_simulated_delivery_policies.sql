DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['appointment_presence', 'appointment_reminder', 'simulated_delivery'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END $$;

GRANT SELECT ON appointment_presence, simulated_delivery TO vista_app;
CREATE POLICY read_presence ON appointment_presence FOR SELECT TO vista_app
  USING (vista_private.can_manage_appointments(organization_id));
CREATE POLICY read_simulated_delivery ON simulated_delivery FOR SELECT TO vista_app
  USING (vista_private.can_manage_appointments(organization_id));

CREATE FUNCTION vista_private.schedule_appointment_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  queued uuid;
BEGIN
  IF NEW.status <> 'confirmed' OR NEW.starts_at <= clock_timestamp() + interval '24 hours' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'confirmed' AND OLD.starts_at = NEW.starts_at THEN RETURN NEW; END IF;
  INSERT INTO public.outbox_event (organization_id, type, resource_id, correlation_id, available_at)
  VALUES (NEW.organization_id, 'appointment.reminder', NEW.id, gen_random_uuid(), NEW.starts_at - interval '24 hours')
  RETURNING id INTO queued;
  INSERT INTO public.appointment_reminder (organization_id, event_id, expected_start)
    VALUES (NEW.organization_id, queued, NEW.starts_at);
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION vista_private.schedule_appointment_reminder() FROM PUBLIC;
CREATE TRIGGER schedule_simulated_appointment_reminder AFTER INSERT OR UPDATE OF starts_at, status ON appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.schedule_appointment_reminder();

CREATE FUNCTION vista_private.simulate_appointment_message(event uuid, lease uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.simulated_delivery (organization_id, event_id, type, masked_recipient, content)
  SELECT o.organization_id, o.id, o.type, '•••' || right(p.phone, 4),
    CASE o.type
      WHEN 'appointment.requested' THEN 'Sua solicitação de horário aguarda aprovação.'
      WHEN 'appointment.booked' THEN 'Seu horário foi confirmado.'
      WHEN 'appointment.approved' THEN 'A clínica aprovou sua reserva.'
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
REVOKE ALL ON FUNCTION vista_private.simulate_appointment_message(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.simulate_appointment_message(uuid, uuid) TO vista_worker;

CREATE FUNCTION vista_private.public_whatsapp_preference(token_hash text, enabled boolean, correlation uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
BEGIN
  SELECT a.* INTO booked FROM public.appointment AS a
    WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp();
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.patient SET whatsapp_allowed = enabled, whatsapp_preference_at = clock_timestamp()
    WHERE organization_id = booked.organization_id AND id = booked.patient_id AND whatsapp_allowed IS DISTINCT FROM enabled;
  IF FOUND THEN
    INSERT INTO public.audit_event (organization_id, actor_kind, action, resource_id, correlation_id)
      VALUES (booked.organization_id, 'public',
        CASE WHEN enabled THEN 'communication.whatsapp_opt_in' ELSE 'communication.whatsapp_opt_out' END, booked.patient_id, correlation);
    IF enabled THEN
      INSERT INTO public.outbox_event (organization_id, type, resource_id, correlation_id)
        VALUES (booked.organization_id, 'appointment.whatsapp_opt_in', booked.id, correlation);
    END IF;
  END IF;
  RETURN true;
END
$$;

CREATE FUNCTION vista_private.confirm_public_attendance(token_hash text, correlation uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  booked public.appointment%ROWTYPE;
  inserted uuid;
BEGIN
  SELECT a.* INTO booked FROM public.appointment AS a
    WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND OR booked.status <> 'confirmed' OR booked.starts_at <= clock_timestamp() THEN RETURN false; END IF;
  INSERT INTO public.appointment_presence (organization_id, appointment_id) VALUES (booked.organization_id, booked.id)
    ON CONFLICT (organization_id, appointment_id) DO UPDATE SET confirmed_at = clock_timestamp()
    WHERE appointment_presence.confirmed_at < (
      SELECT max(h.recorded_at) FROM public.appointment_history AS h
      WHERE h.organization_id = booked.organization_id AND h.appointment_id = booked.id AND h.action = 'rescheduled'
    ) RETURNING appointment_id INTO inserted;
  IF inserted IS NOT NULL THEN
    PERFORM vista_private.record_nonaccount_appointment(booked.organization_id, booked.id, 'public',
      'attendance_confirmed', booked.starts_at, booked.starts_at, correlation);
  END IF;
  RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION vista_private.public_reservation(token_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('clinic', o.name, 'service', a.service_label, 'timeZone', o.time_zone,
    'startsAt', a.starts_at, 'status', CASE
      WHEN a.status = 'pending' AND a.approval_deadline <= statement_timestamp() THEN 'expired'
      ELSE a.status::text END,
    'attendanceConfirmed', EXISTS (SELECT FROM public.appointment_presence AS presence WHERE presence.organization_id = a.organization_id
      AND presence.appointment_id = a.id AND presence.confirmed_at >= (
        SELECT COALESCE(max(h.recorded_at), a.created_at) FROM public.appointment_history AS h
        WHERE h.organization_id = a.organization_id AND h.appointment_id = a.id AND h.action = 'rescheduled'
      )),
    'canConfirmAttendance', a.status = 'confirmed' AND a.starts_at > statement_timestamp(),
    'whatsappAllowed', p.whatsapp_allowed,
    'canCancel', a.status IN ('pending', 'confirmed')
      AND (a.status <> 'pending' OR a.approval_deadline > statement_timestamp())
      AND a.starts_at > statement_timestamp() + make_interval(hours => COALESCE(s.self_service_cutoff_hours, 48)))
  FROM public.appointment AS a JOIN public.organization AS o ON o.id = a.organization_id
  JOIN public.patient AS p ON p.organization_id = a.organization_id AND p.id = a.patient_id
  LEFT JOIN public.public_booking_settings AS s ON s.organization_id = a.organization_id
  WHERE a.manage_hash = token_hash AND a.manage_expires_at > statement_timestamp()
$$;

REVOKE ALL ON FUNCTION vista_private.public_whatsapp_preference(text, boolean, uuid),
  vista_private.confirm_public_attendance(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.public_whatsapp_preference(text, boolean, uuid),
  vista_private.confirm_public_attendance(text, uuid) TO vista_app;

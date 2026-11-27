DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['waitlist_settings', 'waitlist_entry', 'waitlist_opportunity', 'waitlist_offer'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
    EXECUTE format('GRANT SELECT ON %I TO vista_app', table_name);
    EXECUTE format('CREATE POLICY waitlist_clinic_read ON %I FOR SELECT TO vista_app
      USING (vista_private.can_manage_appointments(organization_id))', table_name);
  END LOOP;
END $$;

GRANT INSERT, UPDATE ON waitlist_settings TO vista_app;
CREATE POLICY waitlist_settings_update ON waitlist_settings TO vista_app
  USING (vista_private.can_configure_clinic(organization_id))
  WITH CHECK (vista_private.can_configure_clinic(organization_id));

CREATE FUNCTION vista_private.raw_slot_inventory(
  target uuid, professional uuid, service uuid, local_day date, ignored_appointment uuid, include_occupied boolean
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
    AND (include_occupied OR NOT EXISTS (
      SELECT FROM public.appointment AS a WHERE a.professional_user_id = bounds.user_id AND a.status IN ('pending', 'confirmed')
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(slot.start_time, slot.start_time + bounds.duration, '[)')
    ))
  ORDER BY slot.start_time
$$;
REVOKE ALL ON FUNCTION vista_private.raw_slot_inventory(uuid, uuid, uuid, date, uuid, boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION vista_private.slot_inventory(
  target uuid, professional uuid, service uuid, local_day date, ignored_appointment uuid DEFAULT NULL
) RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.* FROM vista_private.raw_slot_inventory(target, professional, service, local_day, ignored_appointment, false) AS i
$$;

CREATE FUNCTION vista_private.waitlist_insurance_ok(booking public.appointment) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT booking.insurance_plan_id IS NULL OR EXISTS (
    SELECT FROM public.insurance_eligibility AS e
    JOIN public.insurance_plan AS p ON p.organization_id = e.organization_id AND p.id = e.plan_id AND p.active
    JOIN public.insurance_provider AS o ON o.organization_id = p.organization_id AND o.id = p.provider_id AND o.active
    WHERE e.organization_id = booking.organization_id AND e.plan_id = booking.insurance_plan_id
      AND e.professional_id = booking.professional_id AND e.service_id = booking.service_id AND e.active
      AND (NOT e.authorization_required OR booking.insurance_authorization_ref IS NOT NULL)
  )
$$;
REVOKE ALL ON FUNCTION vista_private.waitlist_insurance_ok(public.appointment) FROM PUBLIC;

CREATE FUNCTION vista_private.waitlist_on_release() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status <> 'confirmed' OR NEW.starts_at <> OLD.starts_at THEN
    UPDATE public.waitlist_entry SET status = 'cancelled'
    WHERE organization_id = NEW.organization_id AND appointment_id = NEW.id AND status = 'waiting'
      AND (NEW.status <> 'confirmed' OR desired_start >= NEW.starts_at);
  END IF;
  IF OLD.status IN ('pending', 'confirmed')
    AND (NEW.status IN ('cancelled', 'expired') OR NEW.starts_at <> OLD.starts_at)
    AND EXISTS (
      SELECT FROM public.waitlist_settings AS s WHERE s.organization_id = OLD.organization_id AND s.active
        AND OLD.starts_at > clock_timestamp() + make_interval(mins => s.minimum_notice_minutes)
    ) THEN
    INSERT INTO public.waitlist_opportunity (organization_id, professional_id, starts_at)
      VALUES (OLD.organization_id, OLD.professional_id, OLD.starts_at) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION vista_private.waitlist_on_release() FROM PUBLIC;
CREATE TRIGGER waitlist_capture_release AFTER UPDATE OF starts_at, status ON appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.waitlist_on_release();

CREATE FUNCTION vista_private.register_waitlist(
  source public.appointment, preferred_day date, preferred_time time, correlation uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  wanted timestamptz;
  chosen uuid;
  rules public.waitlist_settings%ROWTYPE;
  current_booking public.appointment%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || source.organization_id, 0));
  SELECT a.* INTO current_booking FROM public.appointment AS a WHERE a.id = source.id AND a.organization_id = source.organization_id;
  IF NOT FOUND OR current_booking.status <> 'confirmed' OR current_booking.starts_at <= clock_timestamp() THEN RETURN NULL; END IF;
  SELECT s.* INTO rules FROM public.waitlist_settings AS s WHERE s.organization_id = source.organization_id AND s.active;
  IF NOT FOUND OR NOT vista_private.has_active_vista_saude(source.organization_id) THEN RETURN NULL; END IF;
  SELECT (preferred_day + preferred_time) AT TIME ZONE o.time_zone INTO wanted
    FROM public.organization AS o WHERE o.id = source.organization_id;
  IF wanted >= current_booking.starts_at OR wanted <= clock_timestamp() + make_interval(mins => rules.minimum_notice_minutes)
    OR NOT vista_private.waitlist_insurance_ok(current_booking)
    OR NOT EXISTS (
      SELECT FROM vista_private.raw_slot_inventory(source.organization_id, current_booking.professional_id,
        current_booking.service_id, preferred_day, current_booking.id, true) AS i WHERE i.starts_at = wanted
    ) THEN RETURN NULL; END IF;

  SELECT e.id INTO chosen FROM public.waitlist_entry AS e WHERE e.organization_id = source.organization_id
    AND e.appointment_id = source.id AND e.desired_start = wanted AND e.status = 'waiting';
  IF FOUND THEN RETURN chosen; END IF;
  UPDATE public.waitlist_entry AS e SET status = 'cancelled'
    WHERE e.organization_id = source.organization_id AND e.appointment_id = source.id AND e.status = 'waiting';
  INSERT INTO public.waitlist_entry (organization_id, appointment_id, desired_start)
    VALUES (source.organization_id, source.id, wanted) RETURNING id INTO chosen;
  IF EXISTS (
    SELECT FROM vista_private.slot_inventory(source.organization_id, current_booking.professional_id,
      current_booking.service_id, preferred_day, current_booking.id) AS i WHERE i.starts_at = wanted
  ) THEN
    INSERT INTO public.waitlist_opportunity (organization_id, professional_id, starts_at)
      VALUES (source.organization_id, current_booking.professional_id, wanted)
      ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO public.audit_event (organization_id, actor_id, actor_kind, action, resource_id, correlation_id)
    VALUES (source.organization_id, vista_private.actor_id(),
      CASE WHEN vista_private.actor_id() IS NULL THEN 'public' ELSE 'account' END,
      'waitlist.entry_registered', chosen, correlation);
  RETURN chosen;
END
$$;
REVOKE ALL ON FUNCTION vista_private.register_waitlist(public.appointment, date, time, uuid) FROM PUBLIC;

CREATE FUNCTION vista_private.staff_waitlist_add(target uuid, appointment uuid, preferred_day date, preferred_time time, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  source public.appointment%ROWTYPE;
BEGIN
  IF NOT vista_private.can_manage_appointments(target) THEN RETURN NULL; END IF;
  SELECT a.* INTO source FROM public.appointment AS a WHERE a.organization_id = target AND a.id = appointment;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN vista_private.register_waitlist(source, preferred_day, preferred_time, correlation);
END
$$;

CREATE FUNCTION vista_private.guest_waitlist_add(token_hash text, preferred_day date, preferred_time time, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  source public.appointment%ROWTYPE;
BEGIN
  SELECT a.* INTO source FROM public.appointment AS a WHERE a.manage_hash = token_hash AND a.manage_expires_at > clock_timestamp();
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN vista_private.register_waitlist(source, preferred_day, preferred_time, correlation);
END
$$;

CREATE FUNCTION vista_private.waitlist_candidates(target public.waitlist_opportunity)
RETURNS TABLE (entry_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT e.id FROM public.waitlist_entry AS e
  JOIN public.appointment AS a ON a.organization_id = e.organization_id AND a.id = e.appointment_id
  JOIN public.organization AS o ON o.id = e.organization_id
  WHERE e.organization_id = target.organization_id AND e.desired_start = target.starts_at AND e.status = 'waiting'
    AND a.professional_id = target.professional_id AND a.status = 'confirmed' AND a.starts_at > target.starts_at
    AND vista_private.waitlist_insurance_ok(a)
    AND NOT EXISTS (SELECT FROM public.waitlist_offer AS offer WHERE offer.organization_id = target.organization_id
      AND offer.opportunity_id = target.id AND offer.entry_id = e.id)
    AND EXISTS (SELECT FROM vista_private.slot_inventory(a.organization_id, a.professional_id, a.service_id,
      (target.starts_at AT TIME ZONE o.time_zone)::date, a.id) AS slot WHERE slot.starts_at = target.starts_at)
  ORDER BY e.created_at, e.id
$$;
REVOKE ALL ON FUNCTION vista_private.waitlist_candidates(public.waitlist_opportunity) FROM PUBLIC;

CREATE FUNCTION vista_private.distribute_waitlist() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  opportunity public.waitlist_opportunity%ROWTYPE;
  settings public.waitlist_settings%ROWTYPE;
  expiry timestamptz;
  created record;
  total integer := 0;
BEGIN
  SELECT q.* INTO opportunity FROM public.waitlist_opportunity AS q
  WHERE q.status = 'open' AND q.next_run_at <= clock_timestamp()
  ORDER BY q.next_run_at, q.id FOR UPDATE SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN -1; END IF;
  SELECT s.* INTO settings FROM public.waitlist_settings AS s WHERE s.organization_id = opportunity.organization_id AND s.active;
  IF NOT FOUND OR NOT vista_private.has_active_vista_saude(opportunity.organization_id)
    OR opportunity.starts_at <= clock_timestamp() + make_interval(mins => settings.minimum_notice_minutes) THEN
    UPDATE public.waitlist_offer SET status = 'closed' WHERE organization_id = opportunity.organization_id AND opportunity_id = opportunity.id AND status = 'pending';
    UPDATE public.waitlist_opportunity SET status = 'closed' WHERE id = opportunity.id;
    RETURN 0;
  END IF;

  UPDATE public.waitlist_offer SET status = 'expired' WHERE organization_id = opportunity.organization_id
    AND opportunity_id = opportunity.id AND status = 'pending' AND expires_at <= clock_timestamp();
  SELECT min(offer.expires_at) INTO expiry FROM public.waitlist_offer AS offer
    WHERE offer.organization_id = opportunity.organization_id AND offer.opportunity_id = opportunity.id AND offer.status = 'pending';
  IF expiry IS NOT NULL THEN
    UPDATE public.waitlist_opportunity SET next_run_at = expiry WHERE id = opportunity.id;
    RETURN 0;
  END IF;
  expiry := least(clock_timestamp() + make_interval(mins => settings.response_minutes),
    opportunity.starts_at - make_interval(mins => settings.minimum_notice_minutes));
  FOR created IN
    INSERT INTO public.waitlist_offer (organization_id, opportunity_id, entry_id, expires_at)
    SELECT opportunity.organization_id, opportunity.id, c.entry_id, expiry
    FROM vista_private.waitlist_candidates(opportunity) AS c
    LIMIT CASE WHEN settings.strategy = 'chronological' THEN 1 ELSE NULL END
    ON CONFLICT DO NOTHING RETURNING id
  LOOP
    INSERT INTO public.outbox_event (organization_id, type, resource_id, correlation_id)
      VALUES (opportunity.organization_id, 'waitlist.offered', created.id, gen_random_uuid());
    total := total + 1;
  END LOOP;

  UPDATE public.waitlist_opportunity SET next_run_at = expiry, status = CASE WHEN total > 0 THEN 'open' ELSE 'closed' END
    WHERE id = opportunity.id;
  RETURN total;
END
$$;

CREATE FUNCTION vista_private.waitlist_confirm(offer_id uuid, correlation uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  choice public.waitlist_offer%ROWTYPE;
  opportunity public.waitlist_opportunity%ROWTYPE;
  source public.appointment%ROWTYPE;
  rules public.waitlist_settings%ROWTYPE;
  zone text;
  day date;
  current_slot record;
BEGIN
  SELECT o.* INTO choice FROM public.waitlist_offer AS o WHERE o.id = offer_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || choice.organization_id, 0));
  SELECT q.* INTO opportunity FROM public.waitlist_opportunity AS q
    WHERE q.id = choice.opportunity_id AND q.organization_id = choice.organization_id FOR UPDATE;
  SELECT o.* INTO choice FROM public.waitlist_offer AS o WHERE o.id = offer_id FOR UPDATE;
  IF choice.status = 'accepted' THEN RETURN opportunity.starts_at; END IF;
  IF choice.status <> 'pending' OR choice.expires_at <= clock_timestamp() OR opportunity.status <> 'open' THEN RETURN NULL; END IF;
  SELECT a.* INTO source FROM public.waitlist_entry AS e
    JOIN public.appointment AS a ON a.organization_id = e.organization_id AND a.id = e.appointment_id
    WHERE e.organization_id = choice.organization_id AND e.id = choice.entry_id AND e.status = 'waiting'
      AND e.desired_start = opportunity.starts_at FOR UPDATE OF a;
  IF NOT FOUND OR source.status <> 'confirmed' OR source.starts_at <= opportunity.starts_at
    OR source.professional_id <> opportunity.professional_id THEN RETURN NULL; END IF;
  SELECT s.* INTO rules FROM public.waitlist_settings AS s WHERE s.organization_id = source.organization_id AND s.active;
  IF NOT FOUND OR NOT vista_private.has_active_vista_saude(source.organization_id)
    OR opportunity.starts_at <= clock_timestamp() + make_interval(mins => rules.minimum_notice_minutes)
    OR NOT vista_private.waitlist_insurance_ok(source) THEN RETURN NULL; END IF;
  SELECT o.time_zone INTO zone FROM public.organization AS o WHERE o.id = source.organization_id;
  day := (opportunity.starts_at AT TIME ZONE zone)::date;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule:' || source.organization_id || ':' || source.professional_id || ':' || extract(isodow FROM day)::integer, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('professional-occupancy:' || source.professional_user_id, 0));
  SELECT i.* INTO current_slot FROM vista_private.slot_inventory(
    source.organization_id, source.professional_id, source.service_id, day, source.id
  ) AS i WHERE i.starts_at = opportunity.starts_at;
  IF NOT FOUND OR choice.expires_at <= clock_timestamp() THEN RETURN NULL; END IF;

  UPDATE public.waitlist_entry SET status = 'accepted' WHERE id = choice.entry_id AND organization_id = source.organization_id;
  UPDATE public.waitlist_offer SET status = 'accepted' WHERE id = choice.id;
  UPDATE public.waitlist_offer SET status = 'closed' WHERE organization_id = source.organization_id
    AND opportunity_id = opportunity.id AND id <> choice.id AND status = 'pending';
  UPDATE public.waitlist_opportunity SET status = 'won' WHERE id = opportunity.id;
  UPDATE public.appointment SET starts_at = current_slot.starts_at, ends_at = current_slot.ends_at,
    manage_expires_at = CASE WHEN manage_hash IS NOT NULL THEN current_slot.ends_at + interval '7 days' END
  WHERE id = source.id;
  PERFORM vista_private.record_nonaccount_appointment(source.organization_id, source.id, 'public',
    'rescheduled', source.starts_at, current_slot.starts_at, correlation);
  RETURN current_slot.starts_at;
END
$$;

CREATE FUNCTION vista_private.waitlist_offer_view(offer_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('clinic', o.name, 'service', a.service_label, 'timeZone', o.time_zone,
    'desiredStart', q.starts_at, 'expiresAt', f.expires_at,
    'status', CASE WHEN f.status = 'pending' AND f.expires_at <= statement_timestamp() THEN 'expired' ELSE f.status END)
  FROM public.waitlist_offer AS f JOIN public.waitlist_opportunity AS q ON q.organization_id = f.organization_id AND q.id = f.opportunity_id
  JOIN public.waitlist_entry AS e ON e.organization_id = f.organization_id AND e.id = f.entry_id
  JOIN public.appointment AS a ON a.organization_id = e.organization_id AND a.id = e.appointment_id
  JOIN public.organization AS o ON o.id = f.organization_id
  WHERE f.id = offer_id AND f.created_at > statement_timestamp() - interval '7 days'
$$;

CREATE FUNCTION vista_private.guest_waitlist_view(token_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('canJoin', s.active AND a.status = 'confirmed' AND a.starts_at > statement_timestamp()
    AND vista_private.has_active_vista_saude(a.organization_id), 'desiredStart', e.desired_start,
    'offers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'startsAt', q.starts_at, 'expiresAt', f.expires_at) ORDER BY f.expires_at)
      FROM public.waitlist_offer AS f JOIN public.waitlist_opportunity AS q ON q.organization_id = f.organization_id AND q.id = f.opportunity_id
      WHERE f.organization_id = a.organization_id AND f.entry_id = e.id AND f.status = 'pending' AND q.status = 'open'
        AND f.expires_at > statement_timestamp()
    ), '[]'::jsonb))
  FROM public.appointment AS a
  LEFT JOIN public.waitlist_settings AS s ON s.organization_id = a.organization_id
  LEFT JOIN public.waitlist_entry AS e ON e.organization_id = a.organization_id AND e.appointment_id = a.id AND e.status = 'waiting'
  WHERE a.manage_hash = token_hash AND a.manage_expires_at > statement_timestamp()
$$;

CREATE FUNCTION vista_private.simulate_waitlist_message(event uuid, lease uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.simulated_delivery (organization_id, event_id, type, masked_recipient, content)
  SELECT o.organization_id, o.id, o.type, '•••' || right(p.phone, 4),
    'Surgiu um horário mais cedo. Consulte a reserva para decidir dentro do prazo.'
  FROM public.outbox_event AS o
  JOIN public.waitlist_offer AS f ON f.organization_id = o.organization_id AND f.id = o.resource_id
  JOIN public.waitlist_entry AS e ON e.organization_id = f.organization_id AND e.id = f.entry_id
  JOIN public.appointment AS a ON a.organization_id = e.organization_id AND a.id = e.appointment_id
  JOIN public.patient AS p ON p.organization_id = a.organization_id AND p.id = a.patient_id
  WHERE o.id = event AND o.lease_token = lease AND o.lease_until > clock_timestamp()
    AND o.organization_id = vista_private.organization_id() AND o.id = nullif(current_setting('vista.event_id', true), '')::uuid
    AND o.type = 'waitlist.offered' AND o.completed_at IS NULL AND o.failed_at IS NULL
    AND f.status = 'pending' AND f.expires_at > clock_timestamp() AND p.whatsapp_allowed AND p.phone IS NOT NULL
  ON CONFLICT DO NOTHING
$$;

REVOKE ALL ON FUNCTION vista_private.staff_waitlist_add(uuid, uuid, date, time, uuid), vista_private.guest_waitlist_add(text, date, time, uuid),
  vista_private.waitlist_confirm(uuid, uuid), vista_private.waitlist_offer_view(uuid), vista_private.guest_waitlist_view(text),
  vista_private.distribute_waitlist(), vista_private.simulate_waitlist_message(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.staff_waitlist_add(uuid, uuid, date, time, uuid), vista_private.guest_waitlist_add(text, date, time, uuid),
  vista_private.waitlist_confirm(uuid, uuid), vista_private.waitlist_offer_view(uuid), vista_private.guest_waitlist_view(text) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.distribute_waitlist(), vista_private.simulate_waitlist_message(uuid, uuid) TO vista_worker;

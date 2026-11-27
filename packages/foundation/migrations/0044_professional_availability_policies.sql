ALTER TABLE clinic_availability_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_availability_request FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance ON clinic_availability_request TO vista_migrate USING (true) WITH CHECK (true);
GRANT SELECT ON clinic_availability_request TO vista_app;
CREATE POLICY availability_request_read ON clinic_availability_request FOR SELECT TO vista_app USING (
  vista_private.can_review_schedule(organization_id) OR
  (requested_by = vista_private.actor_id() AND vista_private.can_request_schedule(organization_id,membership_id))
);

CREATE FUNCTION vista_private.professional_service_options(target uuid)
RETURNS TABLE (id uuid, name text, minutes integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.id, s.name, coalesce(ps.duration_minutes,s.duration_minutes)
  FROM public.professional_service ps
  JOIN public.clinic_service s ON (s.organization_id,s.id) = (ps.organization_id,ps.service_id)
  WHERE ps.organization_id = target AND s.active AND ps.active
    AND vista_private.can_request_schedule(target,ps.professional_id)
  ORDER BY s.name,s.id
$$;

CREATE FUNCTION vista_private.apply_availability_request(item public.clinic_availability_request) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  zone text;
  civil_first date;
  civil_last date;
  weekly integer;
  from_time time;
  until_time time;
  current_minutes integer;
  new_minutes integer;
  service uuid;
BEGIN
  SELECT time_zone INTO zone FROM public.organization WHERE id = item.organization_id;
  IF zone IS NULL THEN RETURN false; END IF;
  IF item.kind = 'duration' THEN
    service := (item.payload->>'serviceId')::uuid;
    new_minutes := (item.payload->>'minutes')::integer;
    SELECT coalesce(ps.duration_minutes, s.duration_minutes) INTO current_minutes
      FROM public.professional_service ps JOIN public.clinic_service s
        ON (s.organization_id,s.id) = (ps.organization_id,ps.service_id)
      WHERE ps.organization_id = item.organization_id AND ps.professional_id = item.membership_id
        AND ps.service_id = service AND ps.active AND s.active;
    IF NOT FOUND OR current_minutes IS DISTINCT FROM item.previous_minutes OR new_minutes NOT BETWEEN 5 AND 480 THEN RETURN false; END IF;
    UPDATE public.professional_service SET duration_minutes = new_minutes WHERE organization_id = item.organization_id
      AND professional_id = item.membership_id AND service_id = service;
    RETURN FOUND;
  END IF;

  civil_first := (item.payload->>'day')::date;
  civil_last := (item.payload->>'through')::date;
  weekly := (item.payload->>'weekday')::integer;
  IF item.kind = 'absence' THEN
    IF civil_first IS NULL OR civil_last IS NULL OR civil_last - civil_first NOT BETWEEN 0 AND 30
      OR civil_first < (statement_timestamp() AT TIME ZONE zone)::date THEN RETURN false; END IF;
    IF EXISTS (SELECT FROM public.appointment a WHERE a.organization_id = item.organization_id AND a.professional_id = item.membership_id
      AND a.status IN ('pending','confirmed') AND a.ends_at > statement_timestamp()
      AND (a.starts_at AT TIME ZONE zone)::date BETWEEN civil_first AND civil_last) THEN RETURN false; END IF;
    INSERT INTO public.schedule_block (organization_id,professional_id,day,reason)
      SELECT item.organization_id,item.membership_id,d::date,item.reason FROM generate_series(civil_first,civil_last,interval '1 day') d
      ON CONFLICT DO NOTHING;
    RETURN true;
  END IF;
  IF item.kind = 'break' THEN
    from_time := (item.payload->>'beginsAt')::time;
    until_time := (item.payload->>'endsAt')::time;
    IF num_nonnulls(civil_first,weekly) <> 1 OR weekly NOT BETWEEN 1 AND 7 OR from_time >= until_time
      OR civil_first < (statement_timestamp() AT TIME ZONE zone)::date THEN RETURN false; END IF;
    IF EXISTS (SELECT FROM public.appointment a WHERE a.organization_id = item.organization_id AND a.professional_id = item.membership_id
      AND a.status IN ('pending','confirmed') AND a.ends_at > statement_timestamp()
      AND ((a.starts_at AT TIME ZONE zone)::date = civil_first OR extract(isodow FROM a.starts_at AT TIME ZONE zone) = weekly)
      AND (a.starts_at AT TIME ZONE zone)::time < until_time AND (a.ends_at AT TIME ZONE zone)::time > from_time)
    THEN RETURN false; END IF;
    INSERT INTO public.clinic_schedule_window (organization_id,professional_id,day,weekday,type,begins_at,ends_at,reason)
      VALUES (item.organization_id,item.membership_id,civil_first,weekly,'block',from_time,until_time,item.reason);
    RETURN true;
  END IF;
  RETURN false;
END $$;

CREATE FUNCTION vista_private.submit_availability_request(target uuid, input jsonb, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  member uuid;
  item public.clinic_availability_request%ROWTYPE;
  visible_policy text;
  subject_value text;
  previous integer;
BEGIN
  SELECT id INTO member FROM public.membership WHERE organization_id = target AND user_id = actor AND status = 'active';
  IF member IS NULL OR NOT vista_private.can_request_schedule(target,member) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target::text,0));
  visible_policy := vista_private.schedule_policy(target);
  IF visible_policy = 'blocked' THEN RETURN NULL; END IF;
  IF input->>'kind' = 'duration' THEN
    subject_value := input->>'serviceId';
    SELECT minutes INTO previous FROM vista_private.professional_service_options(target) WHERE id = subject_value::uuid;
    IF NOT FOUND OR previous = (input->>'minutes')::int THEN RETURN NULL; END IF;
  ELSE
    subject_value := coalesce(input->>'day',input->>'weekday');
  END IF;
  IF input->>'kind' NOT IN ('duration','absence','break') OR length(btrim(input->>'reason')) NOT BETWEEN 2 AND 240
    OR subject_value IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO item FROM public.clinic_availability_request WHERE organization_id = target AND membership_id = member
    AND kind = input->>'kind' AND subject = subject_value AND status = 'pending';
  IF FOUND THEN
    IF item.payload = input THEN RETURN item.id; END IF;
    RETURN NULL;
  END IF;
  INSERT INTO public.clinic_availability_request (organization_id,membership_id,requested_by,kind,subject,payload,reason,previous_minutes)
    VALUES (target,member,actor,input->>'kind',subject_value,input,input->>'reason',previous) RETURNING * INTO item;
  IF visible_policy = 'immediate' THEN
    IF NOT vista_private.apply_availability_request(item) THEN
      DELETE FROM public.clinic_availability_request WHERE id = item.id;
      RETURN NULL;
    END IF;
    UPDATE public.clinic_availability_request SET status='approved',decided_by=actor,decided_at=clock_timestamp() WHERE id = item.id;
  END IF;
  INSERT INTO public.audit_event (organization_id,actor_id,action,resource_id,correlation_id)
    VALUES (target,actor, CASE WHEN visible_policy = 'immediate' THEN 'clinic.schedule.extra.decided' ELSE 'clinic.schedule.extra.requested' END,item.id,correlation);
  RETURN item.id;
END $$;

CREATE FUNCTION vista_private.decide_availability_request(target uuid, lookup uuid, decision public.clinic_schedule_change_status, correlation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  item public.clinic_availability_request%ROWTYPE;
BEGIN
  IF NOT vista_private.can_review_schedule(target) OR decision NOT IN ('approved','rejected') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target::text,0));
  SELECT * INTO item FROM public.clinic_availability_request WHERE organization_id = target AND id = lookup FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF item.status = decision THEN RETURN true; END IF;
  IF item.status <> 'pending' THEN RETURN false; END IF;
  IF decision = 'approved' AND (NOT vista_private.professional_is_active(target,item.membership_id)
    OR NOT vista_private.apply_availability_request(item)) THEN RETURN false; END IF;
  UPDATE public.clinic_availability_request SET status=decision,decided_by=vista_private.actor_id(),decided_at=clock_timestamp() WHERE id = lookup;
  INSERT INTO public.audit_event (organization_id,actor_id,action,resource_id,correlation_id)
    VALUES (target,vista_private.actor_id(),'clinic.schedule.extra.decided',lookup,correlation);
  RETURN true;
END $$;

CREATE FUNCTION vista_private.notice_schedule_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  requester uuid;
BEGIN
  IF NEW.action = 'clinic.schedule.decided' THEN
    SELECT requested_by INTO requester FROM public.clinic_schedule_change WHERE organization_id = NEW.organization_id AND id = NEW.resource_id;
  ELSIF NEW.action = 'clinic.schedule.extra.decided' THEN
    SELECT requested_by INTO requester FROM public.clinic_availability_request WHERE organization_id = NEW.organization_id AND id = NEW.resource_id;
  END IF;
  IF requester IS NOT NULL AND requester IS DISTINCT FROM NEW.actor_id
    AND vista_private.has_organization_permission(NEW.organization_id,requester,'clinic.schedule.request') THEN
    INSERT INTO public.staff_notice (organization_id,user_id,category,event,resource_id,source_id)
      VALUES (NEW.organization_id,requester,'schedule',NEW.action,NEW.resource_id,NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER notify_schedule_requester AFTER INSERT ON audit_event FOR EACH ROW EXECUTE FUNCTION vista_private.notice_schedule_decision();

REVOKE ALL ON FUNCTION vista_private.professional_service_options(uuid),
  vista_private.apply_availability_request(public.clinic_availability_request),
  vista_private.submit_availability_request(uuid,jsonb,uuid),
  vista_private.decide_availability_request(uuid,uuid,public.clinic_schedule_change_status,uuid),
  vista_private.notice_schedule_decision() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.professional_service_options(uuid), vista_private.submit_availability_request(uuid,jsonb,uuid),
  vista_private.decide_availability_request(uuid,uuid,public.clinic_schedule_change_status,uuid) TO vista_app;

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
        AND NOT (a.organization_id = target AND a.id IS NOT DISTINCT FROM ignored_appointment)
        AND tsrange(a.starts_at AT TIME ZONE 'UTC', (a.ends_at AT TIME ZONE 'UTC') + make_interval(mins => a.buffer_minutes), '[)')
          && tsrange(slot.start_time AT TIME ZONE 'UTC', (slot.start_time AT TIME ZONE 'UTC') + b.duration + b.buffer, '[)')
    ))
  ORDER BY slot.start_time
$$;

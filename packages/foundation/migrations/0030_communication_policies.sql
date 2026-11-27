DO $$
DECLARE
  relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'staff_conversation', 'staff_conversation_participant', 'staff_conversation_message',
    'staff_notice', 'staff_notice_preference', 'monthly_report'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', relation);
    EXECUTE format('GRANT SELECT ON %I TO vista_app', relation);
  END LOOP;
END $$;

INSERT INTO permission (code, description) VALUES
  ('chat.use', 'Usar conversas da equipe'),
  ('report.read', 'Consultar e exportar relatórios administrativos'),
  ('report.rebuild', 'Reconstruir relatório com justificativa'),
  ('audit.read', 'Consultar auditoria administrativa')
ON CONFLICT DO NOTHING;

INSERT INTO role_permission (organization_id, role_id, permission)
SELECT r.organization_id, r.id, p.code FROM organization_role r CROSS JOIN permission p
WHERE (p.code = 'chat.use' AND r.code IN ('owner', 'administrator', 'professional', 'reception', 'finance'))
  OR (p.code IN ('report.read', 'report.rebuild', 'audit.read') AND r.code IN ('owner', 'administrator'))
  OR (p.code = 'report.read' AND r.code = 'finance')
ON CONFLICT DO NOTHING;

CREATE FUNCTION vista_private.chat_member(target uuid, thread uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.finance_access(target, 'chat.use') AND EXISTS (
    SELECT 1 FROM public.staff_conversation_participant
    WHERE organization_id = target AND conversation_id = thread AND user_id = vista_private.actor_id()
  )
$$;
REVOKE ALL ON FUNCTION vista_private.chat_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.chat_member(uuid, uuid) TO vista_app;

CREATE POLICY participants_only ON staff_conversation FOR SELECT TO vista_app
  USING (vista_private.chat_member(organization_id, id));
CREATE POLICY participants_only ON staff_conversation_participant FOR SELECT TO vista_app
  USING (vista_private.chat_member(organization_id, conversation_id));
CREATE POLICY participants_only ON staff_conversation_message FOR SELECT TO vista_app
  USING (vista_private.chat_member(organization_id, conversation_id));
CREATE POLICY recipient_only ON staff_notice FOR SELECT TO vista_app
  USING (user_id = vista_private.actor_id() AND vista_private.finance_access(organization_id, 'organization.view'));
CREATE POLICY mark_own_notice ON staff_notice FOR UPDATE TO vista_app
  USING (user_id = vista_private.actor_id() AND vista_private.finance_access(organization_id, 'organization.view'))
  WITH CHECK (user_id = vista_private.actor_id() AND vista_private.finance_access(organization_id, 'organization.view'));
GRANT UPDATE (read_at) ON staff_notice TO vista_app;
CREATE POLICY own_preferences ON staff_notice_preference TO vista_app
  USING (user_id = vista_private.actor_id() AND vista_private.finance_access(organization_id, 'organization.view'))
  WITH CHECK (user_id = vista_private.actor_id() AND vista_private.finance_access(organization_id, 'organization.view'));
GRANT INSERT, UPDATE (toast) ON staff_notice_preference TO vista_app;
CREATE POLICY report_access ON monthly_report FOR SELECT TO vista_app
  USING (vista_private.finance_access(organization_id, 'report.read'));
GRANT SELECT ON audit_event TO vista_app;
CREATE POLICY clinic_audit_access ON audit_event FOR SELECT TO vista_app
  USING (vista_private.finance_access(organization_id, 'audit.read'));

CREATE FUNCTION vista_private.chat_people(target uuid) RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.id, u.name FROM public.membership m JOIN public.auth_user u ON u.id = m.user_id
  WHERE m.organization_id = target AND m.status = 'active' AND vista_private.finance_access(target, 'chat.use')
    AND vista_private.has_organization_permission(target, m.user_id, 'chat.use')
  ORDER BY u.name, u.id
$$;

CREATE FUNCTION vista_private.create_conversation(target uuid, people uuid[], title_value text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  participants uuid[];
  thread uuid;
  direct text;
BEGIN
  IF NOT vista_private.finance_access(target, 'chat.use') THEN RETURN NULL; END IF;
  SELECT array_agg(DISTINCT value ORDER BY value) INTO participants FROM unnest(people || actor) AS value;
  IF cardinality(participants) NOT BETWEEN 2 AND 20
    OR (title_value IS NULL AND cardinality(participants) <> 2)
    OR (title_value IS NOT NULL AND char_length(btrim(title_value)) NOT BETWEEN 2 AND 100)
    OR EXISTS (SELECT unnest(participants) EXCEPT SELECT id FROM vista_private.chat_people(target))
  THEN RETURN NULL; END IF;
  IF title_value IS NULL THEN direct := array_to_string(participants, ':'); END IF;
  INSERT INTO public.staff_conversation (organization_id, title, direct_key)
    VALUES (target, title_value, direct) ON CONFLICT (organization_id, direct_key) DO NOTHING
    RETURNING id INTO thread;
  IF thread IS NULL THEN
    SELECT id INTO thread FROM public.staff_conversation WHERE organization_id = target AND direct_key = direct;
  ELSE
    INSERT INTO public.staff_conversation_participant (organization_id, conversation_id, user_id)
      SELECT target, thread, unnest(participants);
  END IF;
  RETURN thread;
END $$;

CREATE FUNCTION vista_private.post_chat_message(target uuid, thread uuid, body text, key uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  saved uuid;
BEGIN
  IF NOT vista_private.chat_member(target, thread) THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.staff_conversation WHERE organization_id = target AND id = thread FOR UPDATE;
  INSERT INTO public.staff_conversation_message (organization_id, conversation_id, sender_id, message, creation_key)
    VALUES (target, thread, actor, body, key) ON CONFLICT (organization_id, conversation_id, creation_key) DO NOTHING
    RETURNING id INTO saved;
  IF saved IS NULL THEN
    SELECT id INTO saved FROM public.staff_conversation_message
      WHERE organization_id = target AND conversation_id = thread AND sender_id = actor AND creation_key = key;
  ELSE
    INSERT INTO public.staff_notice (organization_id, user_id, category, event, resource_id, source_id)
      SELECT target, p.user_id, 'chat', 'chat.message', thread, saved
      FROM public.staff_conversation_participant p
      WHERE p.organization_id = target AND p.conversation_id = thread AND p.user_id <> actor
        AND vista_private.has_organization_permission(target, p.user_id, 'chat.use')
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN saved;
END $$;

CREATE FUNCTION vista_private.mark_chat_read(target uuid, thread uuid, latest integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT vista_private.chat_member(target, thread) THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff_conversation_message
    WHERE organization_id = target AND conversation_id = thread AND sequence = latest)
  THEN RETURN false; END IF;
  UPDATE public.staff_conversation_participant SET seen_through = GREATEST(seen_through, latest)
    WHERE organization_id = target AND conversation_id = thread AND user_id = vista_private.actor_id();
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.chat_people(uuid), vista_private.create_conversation(uuid, uuid[], text),
  vista_private.post_chat_message(uuid, uuid, text, uuid), vista_private.mark_chat_read(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.chat_people(uuid), vista_private.create_conversation(uuid, uuid[], text),
  vista_private.post_chat_message(uuid, uuid, text, uuid), vista_private.mark_chat_read(uuid, uuid, integer) TO vista_app;

CREATE FUNCTION vista_private.copy_reception_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.staff_notice (organization_id, user_id, category, event, resource_id, source_id, created_at, read_at)
    VALUES (NEW.organization_id, NEW.user_id, 'reception', NEW.event, NEW.appointment_id, NEW.id, NEW.created_at, NEW.read_at)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION vista_private.copy_reception_notice() FROM PUBLIC;
CREATE TRIGGER centralize_reception_notice AFTER INSERT ON staff_notification
FOR EACH ROW EXECUTE FUNCTION vista_private.copy_reception_notice();

INSERT INTO staff_notice (organization_id, user_id, category, event, resource_id, source_id, created_at, read_at)
SELECT organization_id, user_id, 'reception', event, appointment_id, id, created_at, read_at FROM staff_notification
ON CONFLICT DO NOTHING;

CREATE FUNCTION vista_private.audit_to_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  category_value text;
  capability text;
BEGIN
  CASE
    WHEN NEW.action IN ('appointment.booked','appointment.cancelled','appointment.requested','appointment.approved')
      THEN category_value := 'agenda'; capability := 'appointment.manage';
    WHEN NEW.action LIKE 'clinic.schedule.%'
      THEN category_value := 'schedule'; capability := 'clinic.schedule.review';
    WHEN NEW.action IN ('finance.claim_changed','finance.refunded')
      THEN category_value := 'finance'; capability := 'finance.read';
    WHEN NEW.action IN ('report.generated','report.rebuilt')
      THEN category_value := 'reports'; capability := 'report.read';
    ELSE RETURN NEW;
  END CASE;
  INSERT INTO public.staff_notice (organization_id, user_id, category, event, resource_id, source_id, created_at)
    SELECT NEW.organization_id, m.user_id, category_value, NEW.action, NEW.resource_id, NEW.id, NEW.created_at
    FROM public.membership m WHERE m.organization_id = NEW.organization_id AND m.status = 'active'
      AND m.user_id IS DISTINCT FROM NEW.actor_id
      AND vista_private.has_organization_permission(NEW.organization_id, m.user_id, capability)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION vista_private.audit_to_notice() FROM PUBLIC;
CREATE TRIGGER notify_admin_event AFTER INSERT ON audit_event
FOR EACH ROW EXECUTE FUNCTION vista_private.audit_to_notice();

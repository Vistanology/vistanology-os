DO $$
DECLARE
  relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'commercial_limit', 'commercial_terms', 'commercial_feature', 'commercial_audit',
    'commercial_support_ticket', 'subscription_payment'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', relation);
  END LOOP;
END $$;

INSERT INTO product (code, name) VALUES ('vista-saude', 'Vista Saúde'), ('vista-finance', 'Vista Finance'),
  ('vista-crm', 'Vista CRM'), ('vista-fit', 'Vista Fit'), ('vista-estoque', 'Vista Estoque'), ('vista-documentos', 'Vista Documentos')
ON CONFLICT DO NOTHING;

CREATE FUNCTION vista_private.platform_access() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT FROM public.platform_grant
    WHERE user_id = vista_private.actor_id() AND permission = 'platform.organizations.manage')
$$;

CREATE FUNCTION vista_private.feature_enabled(target uuid, feature_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT enabled FROM public.commercial_feature WHERE organization_id = target AND name = feature_name), true)
$$;

CREATE OR REPLACE FUNCTION vista_private.chat_member(target uuid, thread uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.feature_enabled(target, 'staff-chat') AND vista_private.finance_access(target, 'chat.use') AND EXISTS (
    SELECT 1 FROM public.staff_conversation_participant
    WHERE organization_id = target AND conversation_id = thread AND user_id = vista_private.actor_id()
  )
$$;

CREATE OR REPLACE FUNCTION vista_private.chat_people(target uuid) RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.id, u.name FROM public.membership m JOIN public.auth_user u ON u.id = m.user_id
  WHERE m.organization_id = target AND m.status = 'active'
    AND vista_private.feature_enabled(target, 'staff-chat') AND vista_private.finance_access(target, 'chat.use')
    AND vista_private.has_organization_permission(target, m.user_id, 'chat.use')
  ORDER BY u.name, u.id
$$;

CREATE FUNCTION vista_private.restrict_feature_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.active AND NOT vista_private.feature_enabled(NEW.organization_id, TG_ARGV[0]) THEN
    RAISE check_violation USING CONSTRAINT = 'commercial_feature_disabled';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER commercial_booking_flag BEFORE INSERT OR UPDATE ON public_booking_settings
  FOR EACH ROW EXECUTE FUNCTION vista_private.restrict_feature_activation('public-booking');
CREATE TRIGGER commercial_waiting_list_flag BEFORE INSERT OR UPDATE ON waitlist_settings
  FOR EACH ROW EXECUTE FUNCTION vista_private.restrict_feature_activation('waiting-list');

CREATE FUNCTION vista_private.enforce_seat_limits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  seat_limit integer;
  occupied integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('commercial:' || NEW.organization_id::text, 0));
  IF TG_TABLE_NAME = 'membership' THEN
    IF NEW.status <> 'active' THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'active' THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' AND EXISTS (SELECT FROM public.membership WHERE organization_id = NEW.organization_id AND user_id = NEW.user_id) THEN RETURN NEW; END IF;
    SELECT max_users INTO seat_limit FROM public.commercial_limit WHERE organization_id = NEW.organization_id;
    SELECT count(*) INTO occupied FROM public.membership WHERE organization_id = NEW.organization_id AND status = 'active';
  ELSE
    IF EXISTS (SELECT FROM public.clinic_professional
      WHERE organization_id = NEW.organization_id AND membership_id = NEW.membership_id) THEN RETURN NEW; END IF;
    SELECT max_professionals INTO seat_limit FROM public.commercial_limit WHERE organization_id = NEW.organization_id;
    SELECT count(*) INTO occupied FROM public.clinic_professional WHERE organization_id = NEW.organization_id;
  END IF;
  IF seat_limit IS NOT NULL AND occupied >= seat_limit THEN RAISE check_violation USING CONSTRAINT = 'commercial_seat_limit'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER organization_seat_limit BEFORE INSERT OR UPDATE OF status ON membership
  FOR EACH ROW EXECUTE FUNCTION vista_private.enforce_seat_limits();
CREATE TRIGGER professional_seat_limit BEFORE INSERT ON clinic_professional
  FOR EACH ROW EXECUTE FUNCTION vista_private.enforce_seat_limits();

CREATE FUNCTION vista_private.platform_summary() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'organizations', coalesce((SELECT jsonb_agg(item ORDER BY item->>'name') FROM (
      SELECT jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name, 'category', o.category, 'status', o.status, 'timeZone', o.time_zone,
        'users', l.max_users, 'professionals', l.max_professionals,
        'features', coalesce((SELECT jsonb_object_agg(f.name, f.enabled) FROM public.commercial_feature f WHERE f.organization_id = o.id), '{}'::jsonb)
      ) AS item FROM public.organization o LEFT JOIN public.commercial_limit l ON l.organization_id = o.id ORDER BY o.name LIMIT 500
    ) list), '[]'::jsonb),
    'products', (SELECT jsonb_agg(jsonb_build_object('code', code, 'name', name) ORDER BY name) FROM public.product),
    'queue', (SELECT jsonb_build_object(
      'pending', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL),
      'failed', count(*) FILTER (WHERE failed_at IS NOT NULL)
    ) FROM public.outbox_event)
  ) WHERE vista_private.platform_access()
$$;

CREATE FUNCTION vista_private.platform_organization(target uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'contracts', coalesce((SELECT jsonb_agg(item) FROM (
      SELECT jsonb_build_object('id', c.id, 'product', c.product, 'status', c.status,
        'enabled', coalesce(e.status = 'active', false), 'startsAt', c.starts_at, 'endsAt', c.ends_at,
        'implementationCents', t.implementation_cents, 'monthlyCents', t.monthly_cents, 'discountCents', t.discount_cents,
        'notes', t.notes) AS item
      FROM public.commercial_contract c
      LEFT JOIN public.commercial_terms t ON (c.organization_id,c.product,c.id) = (t.organization_id,t.product,t.contract_id)
      LEFT JOIN public.product_entitlement e ON (e.organization_id,e.product,e.contract_id) = (c.organization_id,c.product,c.id)
      WHERE c.organization_id = target ORDER BY c.starts_at DESC LIMIT 100
    ) x), '[]'::jsonb),
    'payments', coalesce((SELECT jsonb_agg(item) FROM (
      SELECT jsonb_build_object('id', id, 'product', product, 'amountCents', amount_cents, 'kind', kind,
        'effectiveDate', effective_date, 'reference', reference) AS item
      FROM public.subscription_payment WHERE organization_id = target ORDER BY recorded_at DESC LIMIT 100
    ) x), '[]'::jsonb),
    'support', coalesce((SELECT jsonb_agg(item) FROM (
      SELECT jsonb_build_object('id', id, 'title', title, 'status', status, 'createdAt', created_at) AS item
      FROM public.commercial_support_ticket WHERE organization_id = target ORDER BY created_at DESC LIMIT 100
    ) x), '[]'::jsonb),
    'audit', coalesce((SELECT jsonb_agg(item) FROM (
      SELECT jsonb_build_object('id', id, 'action', action, 'actorId', actor_id, 'createdAt', created_at) AS item
      FROM public.commercial_audit WHERE organization_id = target ORDER BY created_at DESC LIMIT 100
    ) x), '[]'::jsonb)
  ) WHERE vista_private.platform_access() AND EXISTS (SELECT 1 FROM public.organization WHERE id = target)
$$;

CREATE FUNCTION vista_private.platform_create(payload jsonb, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  owner_id uuid;
  org_id uuid;
  role_id_value uuid;
  membership_id_value uuid;
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  SELECT id INTO owner_id FROM public.auth_user
    WHERE lower(email) = lower(payload->>'ownerEmail') AND email_verified
      AND NOT EXISTS (SELECT FROM public.platform_grant g WHERE g.user_id = auth_user.id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.organization (name, slug, category, status, time_zone)
    VALUES (payload->>'name', payload->>'slug', (payload->>'category')::public.commercial_category, 'suspended', payload->>'timeZone')
    RETURNING id INTO org_id;
  INSERT INTO public.organization_role (organization_id, code, name) VALUES (org_id, 'owner', 'Proprietário') RETURNING id INTO role_id_value;
  INSERT INTO public.role_permission (organization_id, role_id, permission)
    SELECT org_id, role_id_value, code FROM public.permission;
  INSERT INTO public.organization_role (organization_id, code, name) VALUES
    (org_id, 'administrator', 'Administrador'), (org_id, 'manager', 'Gerente'), (org_id, 'professional', 'Profissional de saúde'),
    (org_id, 'reception', 'Recepcionista'), (org_id, 'finance', 'Financeiro'), (org_id, 'assistant', 'Auxiliar');
  INSERT INTO public.role_permission (organization_id, role_id, permission)
    SELECT org_id, r.id, p.code FROM public.organization_role r CROSS JOIN public.permission p
    WHERE r.organization_id = org_id AND r.code <> 'owner'
      AND (p.code = 'organization.view'
        OR (r.code = 'professional' AND p.code IN ('chat.use','clinic.schedule.request','encounter.own'))
        OR (r.code IN ('administrator','manager','reception') AND p.code IN
          ('chat.use','patient.read','patient.write','patient.import','appointment.manage','reception.view','reception.check_in','clinic.professionals.view'))
        OR (r.code = 'administrator' AND p.code IN ('organization.invite','clinic.configure','clinic.schedule.review','report.rebuild'))
        OR (r.code IN ('administrator','manager') AND p.code IN ('report.read','audit.read'))
        OR (r.code = 'finance' AND p.code IN ('chat.use','finance.read','finance.receive','finance.adjust','report.read')))
    ON CONFLICT DO NOTHING;
  INSERT INTO public.membership (organization_id, user_id) VALUES (org_id, owner_id) RETURNING id INTO membership_id_value;
  INSERT INTO public.membership_role (organization_id, membership_id, role_id) VALUES (org_id, membership_id_value, role_id_value);
  INSERT INTO public.commercial_audit (organization_id, actor_id, action, details, correlation_id)
    VALUES (org_id, vista_private.actor_id(), 'platform.organization.created', jsonb_build_object('owner', owner_id), correlation);
  RETURN org_id;
END $$;
CREATE FUNCTION vista_private.platform_change(target uuid, command text, payload jsonb, correlation uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  product_code text;
  record_id uuid;
  status_value public.access_status;
  state_value public.organization_status;
  max_users integer;
  max_pros integer;
  enabled_flag boolean;
  existing_contract uuid;
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('commercial:' || target::text, 0));
  IF NOT EXISTS (SELECT FROM public.organization WHERE id = target) THEN RETURN NULL; END IF;
  record_id := target;
  CASE command
    WHEN 'organization' THEN
      state_value := (payload->>'status')::public.organization_status;
      IF state_value = 'active' AND NOT EXISTS (
        SELECT FROM public.product_entitlement e JOIN public.commercial_contract c
          ON (e.organization_id,e.product,e.contract_id) = (c.organization_id,c.product,c.id)
        WHERE e.organization_id = target AND e.status = 'active' AND c.status = 'active'
          AND c.starts_at <= statement_timestamp() AND (c.ends_at IS NULL OR c.ends_at > statement_timestamp())
      ) THEN RETURN NULL; END IF;
      UPDATE public.organization SET status = state_value, category = (payload->>'category')::public.commercial_category WHERE id = target;
    WHEN 'limits' THEN
      max_users := (payload->>'users')::integer;
      max_pros := (payload->>'professionals')::integer;
      IF max_users < (SELECT count(*) FROM public.membership WHERE organization_id = target AND status = 'active')
        OR max_pros < (SELECT count(*) FROM public.clinic_professional WHERE organization_id = target) THEN RETURN NULL; END IF;
      INSERT INTO public.commercial_limit (organization_id, max_users, max_professionals) VALUES (target,max_users,max_pros)
        ON CONFLICT (organization_id) DO UPDATE SET max_users = EXCLUDED.max_users, max_professionals = EXCLUDED.max_professionals;
    WHEN 'feature' THEN
      enabled_flag := (payload->>'enabled')::boolean;
      INSERT INTO public.commercial_feature (organization_id, name, enabled) VALUES (target,payload->>'name',enabled_flag)
        ON CONFLICT (organization_id,name) DO UPDATE SET enabled = EXCLUDED.enabled;
      IF NOT enabled_flag AND payload->>'name' = 'public-booking' THEN
        UPDATE public.public_booking_settings SET active = false WHERE organization_id = target AND active;
      ELSIF NOT enabled_flag AND payload->>'name' = 'waiting-list' THEN
        UPDATE public.waitlist_settings SET active = false WHERE organization_id = target AND active;
      END IF;
    WHEN 'contract' THEN
      product_code := payload->>'product';
      status_value := (payload->>'status')::public.access_status;
      enabled_flag := (payload->>'enabled')::boolean;
      existing_contract := (payload->>'contractId')::uuid;
      IF NOT EXISTS (SELECT FROM public.product WHERE code = product_code) OR (enabled_flag AND status_value <> 'active')
        OR (existing_contract IS NOT NULL AND NOT EXISTS (
          SELECT FROM public.commercial_contract WHERE organization_id = target AND id = existing_contract AND product = product_code
        )) THEN RETURN NULL; END IF;
      IF existing_contract IS NULL THEN
        INSERT INTO public.commercial_contract (organization_id, product, status, starts_at, ends_at)
          VALUES (target,product_code,status_value,(payload->>'startsAt')::timestamptz,(payload->>'endsAt')::timestamptz) RETURNING id INTO record_id;
      ELSE
        record_id := existing_contract;
        UPDATE public.commercial_contract SET status = status_value, starts_at = (payload->>'startsAt')::timestamptz,
          ends_at = (payload->>'endsAt')::timestamptz WHERE organization_id = target AND id = record_id;
      END IF;
      INSERT INTO public.commercial_terms (organization_id, product, contract_id, implementation_cents, monthly_cents, discount_cents, notes)
        VALUES (target,product_code,record_id,(payload->>'implementationCents')::integer,(payload->>'monthlyCents')::integer,
          (payload->>'discountCents')::integer,payload->>'notes')
        ON CONFLICT (organization_id,product,contract_id) DO UPDATE SET implementation_cents = EXCLUDED.implementation_cents,
          monthly_cents = EXCLUDED.monthly_cents, discount_cents = EXCLUDED.discount_cents, notes = EXCLUDED.notes, updated_at = clock_timestamp();
      IF enabled_flag THEN
        INSERT INTO public.product_entitlement (organization_id, product, contract_id, status)
          VALUES (target,product_code,record_id,'active')
          ON CONFLICT (organization_id,product) DO UPDATE SET contract_id = EXCLUDED.contract_id,status = EXCLUDED.status;
      ELSE
        UPDATE public.product_entitlement SET status = CASE WHEN status_value = 'ended' THEN 'ended'::public.access_status ELSE 'suspended'::public.access_status END
          WHERE organization_id = target AND product = product_code AND contract_id = record_id;
      END IF;
    WHEN 'payment' THEN
      product_code := payload->>'product';
      existing_contract := (payload->>'contractId')::uuid;
      SELECT id INTO record_id FROM public.subscription_payment
        WHERE organization_id = target AND creation_key = (payload->>'key')::uuid;
      IF FOUND THEN RETURN record_id; END IF;
      IF NOT EXISTS (SELECT FROM public.commercial_contract WHERE organization_id = target AND id = existing_contract AND product = product_code)
        OR (payload->>'effectiveDate')::date > (statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN RETURN NULL; END IF;
      INSERT INTO public.subscription_payment (organization_id,product,contract_id,amount_cents,kind,effective_date,reference,actor_id,creation_key)
        VALUES (target, product_code, existing_contract, (payload->>'amountCents')::integer, payload->>'kind',
          (payload->>'effectiveDate')::date, payload->>'reference',actor,(payload->>'key')::uuid) RETURNING id INTO record_id;
    WHEN 'support' THEN
      IF payload->>'ticketId' IS NULL THEN
        INSERT INTO public.commercial_support_ticket (organization_id,title,created_by)
          VALUES (target,payload->>'title',actor) RETURNING id INTO record_id;
      ELSE
        UPDATE public.commercial_support_ticket SET status='resolved', resolved_at=coalesce(resolved_at,clock_timestamp())
          WHERE organization_id = target AND id = (payload->>'ticketId')::uuid RETURNING id INTO record_id;
        IF NOT FOUND THEN RETURN NULL; END IF;
      END IF;
    ELSE RETURN NULL;
  END CASE;
  INSERT INTO public.commercial_audit (organization_id, actor_id, action, details, correlation_id)
    VALUES (target, actor, 'platform.' || command, (payload - 'notes' - 'reference' - 'title') || jsonb_build_object('recordId',record_id), correlation);
  RETURN record_id;
END $$;

CREATE FUNCTION vista_private.clinic_commercial_member(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.membership m
    JOIN public.membership_role mr ON (mr.organization_id,mr.membership_id) = (m.organization_id,m.id)
    JOIN public.organization_role r ON (r.organization_id,r.id) = (mr.organization_id,mr.role_id)
    WHERE m.organization_id = target AND m.user_id = vista_private.actor_id() AND m.status = 'active' AND r.code = 'owner')
$$;

CREATE FUNCTION vista_private.clinic_commercial_summary(target uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', o.id, 'name', o.name, 'status', o.status,
    'users', l.max_users, 'professionals', l.max_professionals,
    'features', coalesce((SELECT jsonb_object_agg(f.name, f.enabled) FROM public.commercial_feature f WHERE f.organization_id = o.id),'{}'::jsonb),
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object('name', p.name, 'status', e.status, 'endsAt', c.ends_at))
      FROM public.product_entitlement e JOIN public.product p ON p.code = e.product
      JOIN public.commercial_contract c ON (c.organization_id,c.product,c.id) = (e.organization_id,e.product,e.contract_id)
      WHERE e.organization_id = o.id), '[]'::jsonb))
  FROM public.organization o LEFT JOIN public.commercial_limit l ON l.organization_id = o.id
  WHERE o.id = target AND vista_private.clinic_commercial_member(target)
$$;

CREATE FUNCTION vista_private.clinic_support(target uuid, title_value text, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  output_id uuid;
BEGIN
  IF NOT vista_private.clinic_commercial_member(target) OR length(btrim(title_value)) NOT BETWEEN 8 AND 180 THEN RETURN NULL; END IF;
  INSERT INTO public.commercial_support_ticket (organization_id,title,created_by)
    VALUES (target,title_value,vista_private.actor_id()) RETURNING id INTO output_id;
  INSERT INTO public.commercial_audit (organization_id,actor_id,action,details,correlation_id)
    VALUES (target,vista_private.actor_id(),'clinic.support.requested',jsonb_build_object('recordId',output_id),correlation);
  RETURN output_id;
END $$;

CREATE FUNCTION vista_private.clinic_recovery(target uuid, dataset text, after_id uuid, correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  records jsonb;
BEGIN
  IF NOT vista_private.clinic_commercial_member(target) THEN RETURN NULL; END IF;
  CASE dataset
    WHEN 'patients' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(p) - 'creation_key' ORDER BY p.id),'[]'::jsonb) INTO records FROM (
        SELECT id, name, phone, email, external_code, whatsapp_allowed, created_at, updated_at
        FROM public.patient WHERE organization_id = target AND (after_id IS NULL OR id > after_id) ORDER BY id LIMIT 501
      ) p;
    WHEN 'appointments' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id),'[]'::jsonb) INTO records FROM (
        SELECT id, patient_id, professional_id, service_label, starts_at, ends_at, status, insurance_plan_id, created_at
        FROM public.appointment WHERE organization_id = target AND (after_id IS NULL OR id > after_id) ORDER BY id LIMIT 501
      ) a;
    WHEN 'finance' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.id),'[]'::jsonb) INTO records FROM (
        SELECT id, appointment_id, payer, expected_cents, amount_cents, due_date, claim_stage, completed_at,
          (SELECT coalesce(jsonb_agg(jsonb_build_object('type', e.type, 'amountCents', e.amount_cents, 'method', e.method,
            'effectiveDate', e.effective_date)), '[]'::jsonb) FROM public.financial_entry e
            WHERE e.organization_id = target AND e.obligation_id = o.id) AS entries
        FROM public.financial_obligation o WHERE o.organization_id = target AND (after_id IS NULL OR o.id > after_id) ORDER BY o.id LIMIT 501
      ) f;
    ELSE RETURN NULL;
  END CASE;
  INSERT INTO public.audit_event (organization_id,actor_id,action,resource_id,correlation_id)
    VALUES (target,vista_private.actor_id(),'clinic.recovery.exported',target,correlation);
  RETURN jsonb_build_object('entries',CASE WHEN jsonb_array_length(records) > 500 THEN records - 500 ELSE records END,
    'next', CASE WHEN jsonb_array_length(records) > 500 THEN records->499->>'id' ELSE NULL END);
END $$;

REVOKE ALL ON FUNCTION vista_private.platform_access(), vista_private.feature_enabled(uuid,text),
  vista_private.restrict_feature_activation(), vista_private.enforce_seat_limits(),
  vista_private.platform_summary(), vista_private.platform_organization(uuid), vista_private.platform_create(jsonb,uuid),
  vista_private.platform_change(uuid,text,jsonb,uuid), vista_private.clinic_commercial_member(uuid),
  vista_private.clinic_commercial_summary(uuid), vista_private.clinic_support(uuid,text,uuid), vista_private.clinic_recovery(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.platform_access(), vista_private.platform_summary(), vista_private.platform_organization(uuid),
  vista_private.platform_create(jsonb,uuid), vista_private.platform_change(uuid,text,jsonb,uuid),
  vista_private.clinic_commercial_summary(uuid), vista_private.clinic_support(uuid,text,uuid), vista_private.clinic_recovery(uuid,text,uuid,uuid),
  vista_private.feature_enabled(uuid,text) TO vista_app;

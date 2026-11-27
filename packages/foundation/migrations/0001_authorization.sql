CREATE SCHEMA vista_private;
REVOKE ALL ON SCHEMA vista_private FROM PUBLIC;
GRANT USAGE ON SCHEMA vista_private TO vista_app, vista_worker;

CREATE FUNCTION vista_private.actor_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('vista.actor_id', true), '')::uuid
$$;
CREATE FUNCTION vista_private.organization_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('vista.organization_id', true), '')::uuid
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON auth_user, auth_account, auth_session,
  auth_verification, auth_rate_limit TO vista_app;
GRANT SELECT ON organization, membership, organization_role, membership_role,
  role_permission, permission, commercial_contract, product_entitlement, product TO vista_app;
GRANT UPDATE (name) ON organization TO vista_app;
GRANT INSERT ON audit_event, outbox_event TO vista_app;
GRANT SELECT ON outbox_event TO vista_worker;
GRANT UPDATE (completed_at, failed_at, last_failure, lease_until, lease_token, available_at) ON outbox_event TO vista_worker;
GRANT INSERT, SELECT ON processed_event TO vista_worker;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'organization', 'membership', 'organization_role', 'membership_role', 'role_permission',
    'commercial_contract', 'product_entitlement', 'audit_event', 'outbox_event', 'processed_event',
    'platform_grant'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END $$;

CREATE POLICY own_memberships ON membership FOR SELECT TO vista_app USING (
  user_id = vista_private.actor_id() AND status = 'active'
  AND (vista_private.organization_id() IS NULL OR organization_id = vista_private.organization_id())
);

CREATE FUNCTION vista_private.is_member(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT FROM public.membership WHERE organization_id = target)
$$;

CREATE POLICY member_organizations ON organization FOR SELECT TO vista_app
  USING (vista_private.is_member(id));
CREATE POLICY scoped_roles ON organization_role FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.is_member(organization_id)
);
CREATE POLICY scoped_membership_roles ON membership_role FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.is_member(organization_id)
);
CREATE POLICY scoped_role_permissions ON role_permission FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.is_member(organization_id)
);
CREATE POLICY scoped_entitlements ON product_entitlement FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.is_member(organization_id)
);
CREATE POLICY scoped_contracts ON commercial_contract FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.is_member(organization_id)
);

CREATE FUNCTION vista_private.can_edit_organization(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id()
  AND EXISTS (
    SELECT FROM public.membership AS m
    JOIN public.membership_role AS mr ON mr.organization_id = m.organization_id AND mr.membership_id = m.id
    JOIN public.role_permission AS rp ON rp.organization_id = mr.organization_id AND rp.role_id = mr.role_id
    WHERE m.organization_id = target AND rp.permission = 'organization.rename'
  ) AND EXISTS (
    SELECT FROM public.product_entitlement AS e
    JOIN public.commercial_contract AS c
      ON c.id = e.contract_id AND c.organization_id = e.organization_id AND c.product = e.product
    WHERE e.organization_id = target AND e.product = 'vista-saude'
      AND e.status = 'active' AND c.status = 'active'
      AND c.starts_at <= statement_timestamp()
      AND (c.ends_at IS NULL OR c.ends_at > statement_timestamp())
  )
$$;

CREATE POLICY rename_organization ON organization FOR UPDATE TO vista_app
  USING (status = 'active' AND vista_private.can_edit_organization(id))
  WITH CHECK (status = 'active' AND vista_private.can_edit_organization(id));

CREATE POLICY append_audit ON audit_event FOR INSERT TO vista_app WITH CHECK (
  organization_id = vista_private.organization_id() AND actor_id = vista_private.actor_id()
  AND vista_private.is_member(organization_id)
);
CREATE POLICY append_outbox ON outbox_event FOR INSERT TO vista_app WITH CHECK (
  organization_id = vista_private.organization_id() AND vista_private.is_member(organization_id)
  AND attempts = 0 AND completed_at IS NULL AND failed_at IS NULL
  AND lease_token IS NULL AND lease_until IS NULL
);

CREATE POLICY leased_job ON outbox_event TO vista_worker USING (
  organization_id = vista_private.organization_id()
  AND id = nullif(current_setting('vista.event_id', true), '')::uuid
) WITH CHECK (
  organization_id = vista_private.organization_id()
  AND id = nullif(current_setting('vista.event_id', true), '')::uuid
);
CREATE POLICY worker_delivery ON processed_event TO vista_worker USING (
  organization_id = vista_private.organization_id()
  AND event_id = nullif(current_setting('vista.event_id', true), '')::uuid
) WITH CHECK (
  organization_id = vista_private.organization_id()
  AND event_id = nullif(current_setting('vista.event_id', true), '')::uuid
);

CREATE FUNCTION vista_private.claim_outbox()
RETURNS TABLE (id uuid, organization_id uuid, lease_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.outbox_event AS exhausted
  SET failed_at = clock_timestamp(), last_failure = 'retry_limit', lease_token = NULL, lease_until = NULL
  WHERE exhausted.completed_at IS NULL AND exhausted.failed_at IS NULL
    AND exhausted.attempts >= 5 AND exhausted.lease_until <= clock_timestamp();

  RETURN QUERY
  WITH next_event AS (
    SELECT event.id
    FROM public.outbox_event AS event
    WHERE event.completed_at IS NULL AND event.failed_at IS NULL
      AND event.available_at <= clock_timestamp()
      AND (event.lease_until IS NULL OR event.lease_until <= clock_timestamp())
      AND event.attempts < 5
    ORDER BY event.available_at, event.id
    FOR UPDATE SKIP LOCKED LIMIT 1
  )
  UPDATE public.outbox_event AS event
  SET lease_until = clock_timestamp() + interval '1 minute',
      lease_token = gen_random_uuid(), attempts = event.attempts + 1
  FROM next_event
  WHERE event.id = next_event.id
  RETURNING event.id, event.organization_id, event.lease_token;
END
$$;
REVOKE ALL ON FUNCTION vista_private.claim_outbox() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.claim_outbox() TO vista_worker;

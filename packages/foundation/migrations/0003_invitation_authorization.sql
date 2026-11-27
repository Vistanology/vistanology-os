ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON user_preferences TO vista_app;
CREATE POLICY own_preferences ON user_preferences TO vista_app
  USING (user_id = vista_private.actor_id())
  WITH CHECK (user_id = vista_private.actor_id());

ALTER TABLE organization_invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_invitation FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON organization_invitation TO vista_app;
CREATE POLICY maintenance ON organization_invitation TO vista_migrate USING (true) WITH CHECK (true);

CREATE FUNCTION vista_private.has_organization_permission(target uuid, actor uuid, permission_code text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT FROM public.membership AS m
    JOIN public.membership_role AS mr ON mr.organization_id = m.organization_id AND mr.membership_id = m.id
    JOIN public.role_permission AS rp ON rp.organization_id = mr.organization_id AND rp.role_id = mr.role_id
    WHERE m.organization_id = target AND m.user_id = actor AND m.status = 'active'
      AND rp.permission = permission_code
  )
$$;

CREATE FUNCTION vista_private.has_active_vista_saude(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT FROM public.organization AS o
    JOIN public.product_entitlement AS e ON e.organization_id = o.id
    JOIN public.commercial_contract AS c
      ON c.id = e.contract_id AND c.organization_id = e.organization_id AND c.product = e.product
    WHERE o.id = target AND o.status = 'active' AND e.product = 'vista-saude'
      AND e.status = 'active' AND c.status = 'active'
      AND c.starts_at <= statement_timestamp()
      AND (c.ends_at IS NULL OR c.ends_at > statement_timestamp())
  )
$$;

CREATE POLICY manage_own_invites ON organization_invitation FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND created_by = vista_private.actor_id()
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'organization.invite')
);
CREATE POLICY create_scoped_invite ON organization_invitation FOR INSERT TO vista_app WITH CHECK (
  organization_id = vista_private.organization_id() AND created_by = vista_private.actor_id()
  AND accepted_at IS NULL AND accepted_by IS NULL AND email = lower(email)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'organization.invite')
  AND vista_private.has_active_vista_saude(organization_id)
  AND EXISTS (
    SELECT FROM public.organization_role AS r WHERE r.id = role_id
      AND r.organization_id = organization_invitation.organization_id
      AND r.code IN ('professional', 'reception')
  )
);

CREATE FUNCTION vista_private.pending_invitations()
RETURNS TABLE (id uuid, organization_name text, role_name text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.id, o.name, r.name, i.expires_at
  FROM public.organization_invitation AS i
  JOIN public.auth_user AS u ON lower(u.email) = i.email
  JOIN public.organization AS o ON o.id = i.organization_id
  JOIN public.organization_role AS r ON r.id = i.role_id AND r.organization_id = i.organization_id
  WHERE u.id = vista_private.actor_id() AND u.email_verified
    AND i.accepted_at IS NULL AND i.expires_at > statement_timestamp()
    AND vista_private.has_active_vista_saude(i.organization_id)
    AND vista_private.has_organization_permission(i.organization_id, i.created_by, 'organization.invite')
  ORDER BY i.expires_at, i.id
$$;

CREATE FUNCTION vista_private.accept_invitation(target uuid, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  invitation public.organization_invitation%ROWTYPE;
  new_membership uuid;
  member_status public.membership_status;
BEGIN
  SELECT i.* INTO invitation
  FROM public.organization_invitation AS i
  JOIN public.auth_user AS u ON lower(u.email) = i.email
  WHERE i.id = target AND u.id = actor AND u.email_verified
  FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT vista_private.has_active_vista_saude(invitation.organization_id) THEN RETURN NULL; END IF;
  IF invitation.accepted_by = actor THEN RETURN invitation.organization_id; END IF;
  IF invitation.accepted_at IS NOT NULL OR invitation.expires_at <= clock_timestamp()
    OR NOT vista_private.has_organization_permission(invitation.organization_id, invitation.created_by, 'organization.invite')
    OR NOT EXISTS (
      SELECT FROM public.organization_role
      WHERE id = invitation.role_id AND organization_id = invitation.organization_id
        AND code IN ('professional', 'reception')
    )
  THEN RETURN NULL; END IF;

  INSERT INTO public.membership (organization_id, user_id)
    VALUES (invitation.organization_id, actor)
    ON CONFLICT (user_id, organization_id) DO NOTHING;
  SELECT id, status INTO new_membership, member_status FROM public.membership
    WHERE organization_id = invitation.organization_id AND user_id = actor FOR UPDATE;
  IF member_status <> 'active' THEN RETURN NULL; END IF;

  INSERT INTO public.membership_role (organization_id, membership_id, role_id)
    VALUES (invitation.organization_id, new_membership, invitation.role_id) ON CONFLICT DO NOTHING;
  UPDATE public.organization_invitation
    SET accepted_at = clock_timestamp(), accepted_by = actor WHERE id = target;
  INSERT INTO public.audit_event (organization_id, actor_id, action, resource_id, correlation_id)
    VALUES (invitation.organization_id, actor, 'organization.invite-accepted', target, correlation);
  INSERT INTO public.outbox_event (organization_id, type, resource_id, correlation_id)
    VALUES (invitation.organization_id, 'organization.invite-accepted', target, correlation);
  RETURN invitation.organization_id;
END
$$;

REVOKE ALL ON FUNCTION vista_private.pending_invitations(), vista_private.accept_invitation(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pending_invitations(), vista_private.accept_invitation(uuid, uuid) TO vista_app;

INSERT INTO permission (code, description) VALUES ('team.manage','Gerenciar vínculos e cargos da equipe')
ON CONFLICT DO NOTHING;
INSERT INTO role_permission (organization_id,role_id,permission)
SELECT organization_id,id,'team.manage' FROM organization_role WHERE code = 'owner' ON CONFLICT DO NOTHING;

CREATE FUNCTION vista_private.can_manage_team(target uuid, actor uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.has_active_vista_saude(target) AND vista_private.has_organization_permission(target,actor,'team.manage')
    AND EXISTS (
      SELECT 1 FROM public.membership m JOIN public.membership_role mr
        ON (mr.organization_id,mr.membership_id) = (m.organization_id,m.id)
      JOIN public.organization_role r ON (r.organization_id,r.id) = (mr.organization_id,mr.role_id)
      WHERE m.organization_id = target AND m.user_id = actor AND m.status = 'active' AND r.code = 'owner'
    )
$$;

CREATE FUNCTION vista_private.staff_inviter(target uuid, actor uuid, role_code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT role_code <> 'owner' AND vista_private.has_organization_permission(target,actor,'organization.invite')
    AND (role_code IN ('professional','reception') OR vista_private.can_manage_team(target,actor))
$$;

DROP POLICY create_scoped_invite ON organization_invitation;
CREATE POLICY create_scoped_invite ON organization_invitation FOR INSERT TO vista_app WITH CHECK (
  organization_id = vista_private.organization_id() AND created_by = vista_private.actor_id()
  AND accepted_at IS NULL AND accepted_by IS NULL AND email = lower(email)
  AND vista_private.has_active_vista_saude(organization_id)
  AND EXISTS (
    SELECT FROM public.organization_role r WHERE r.id = role_id AND r.organization_id = organization_invitation.organization_id
      AND vista_private.staff_inviter(r.organization_id,vista_private.actor_id(),r.code)
  )
);

CREATE OR REPLACE FUNCTION vista_private.pending_invitations()
RETURNS TABLE (id uuid, organization_name text, role_name text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.id, o.name, r.name, i.expires_at
  FROM public.organization_invitation i JOIN public.auth_user u ON lower(u.email) = i.email
  JOIN public.organization o ON o.id = i.organization_id
  JOIN public.organization_role r ON r.id = i.role_id AND r.organization_id = i.organization_id
  WHERE u.id = vista_private.actor_id() AND u.email_verified AND i.accepted_at IS NULL
    AND i.expires_at > statement_timestamp() AND vista_private.has_active_vista_saude(i.organization_id)
    AND vista_private.staff_inviter(i.organization_id,i.created_by,r.code)
  ORDER BY i.expires_at,i.id
$$;

CREATE OR REPLACE FUNCTION vista_private.accept_invitation(target uuid, correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  invitation public.organization_invitation%ROWTYPE;
  new_membership uuid;
  member_status public.membership_status;
BEGIN
  SELECT i.* INTO invitation FROM public.organization_invitation i JOIN public.auth_user u ON lower(u.email) = i.email
  WHERE i.id = target AND u.id = actor AND u.email_verified FOR UPDATE OF i;
  IF NOT FOUND OR NOT vista_private.has_active_vista_saude(invitation.organization_id) THEN RETURN NULL; END IF;
  IF invitation.accepted_by = actor THEN RETURN invitation.organization_id; END IF;
  IF invitation.accepted_at IS NOT NULL OR invitation.expires_at <= clock_timestamp() OR NOT EXISTS (
    SELECT FROM public.organization_role r WHERE r.id = invitation.role_id AND r.organization_id = invitation.organization_id
      AND vista_private.staff_inviter(r.organization_id,invitation.created_by,r.code)
  ) THEN RETURN NULL; END IF;

  INSERT INTO public.membership (organization_id,user_id) VALUES (invitation.organization_id,actor)
    ON CONFLICT (user_id,organization_id) DO NOTHING;
  SELECT id,status INTO new_membership,member_status FROM public.membership
    WHERE organization_id = invitation.organization_id AND user_id = actor FOR UPDATE;
  IF member_status <> 'active' THEN RETURN NULL; END IF;
  INSERT INTO public.membership_role (organization_id,membership_id,role_id) VALUES (invitation.organization_id,new_membership,invitation.role_id)
    ON CONFLICT DO NOTHING;
  UPDATE public.organization_invitation SET accepted_at = clock_timestamp(), accepted_by = actor WHERE id = target;
  INSERT INTO public.audit_event (organization_id,actor_id,action,resource_id,correlation_id)
    VALUES (invitation.organization_id,actor,'organization.invite-accepted',target,correlation);
  INSERT INTO public.outbox_event (organization_id,type,resource_id,correlation_id)
    VALUES (invitation.organization_id,'organization.invite-accepted',target,correlation);
  RETURN invitation.organization_id;
END $$;

CREATE FUNCTION vista_private.clinic_team_view(target uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'members', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',m.id,'name',u.name,'email',u.email,'active',m.status = 'active',
        'professional',coalesce(p.active,false),'roles',coalesce((SELECT jsonb_agg(mr.role_id)
          FROM public.membership_role mr WHERE (mr.organization_id,mr.membership_id) = (m.organization_id,m.id)),'[]'::jsonb)
      ) ORDER BY u.name,u.id)
      FROM public.membership m JOIN public.auth_user u ON u.id = m.user_id
      LEFT JOIN public.clinic_professional p ON (p.organization_id,p.membership_id) = (m.organization_id,m.id)
      WHERE m.organization_id = target
    ),'[]'::jsonb),
    'roles',coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'code',r.code,'permissions',coalesce((SELECT jsonb_agg(permission ORDER BY permission)
        FROM public.role_permission rp WHERE (rp.organization_id,rp.role_id) = (r.organization_id,r.id)),'[]'::jsonb)) ORDER BY r.name)
      FROM public.organization_role r WHERE r.organization_id = target
    ),'[]'::jsonb),
    'permissions',(SELECT jsonb_agg(jsonb_build_object('code',p.code,'description',p.description) ORDER BY p.description)
      FROM public.permission p WHERE p.code NOT IN ('team.manage','organization.rename','organization.invite','finance.adjust','report.rebuild'))
  ) WHERE target = vista_private.organization_id() AND vista_private.can_manage_team(target,vista_private.actor_id())
$$;

CREATE FUNCTION vista_private.clinic_save_role(target uuid, lookup uuid, name_value text, abilities text[], correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  saved uuid;
BEGIN
  IF target <> vista_private.organization_id() OR NOT vista_private.can_manage_team(target,actor)
    OR length(btrim(name_value)) NOT BETWEEN 2 AND 80
    OR EXISTS (SELECT 1 FROM unnest(abilities) item WHERE item IN
      ('team.manage','organization.rename','organization.invite','finance.adjust','report.rebuild')
      OR NOT vista_private.has_organization_permission(target,actor,item))
  THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target::text,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('team:' || target::text,0));
  IF lookup IS NULL THEN
    INSERT INTO public.organization_role (organization_id,code,name)
      VALUES (target,'custom_' || gen_random_uuid()::text,btrim(name_value)) RETURNING id INTO saved;
  ELSE
    IF NOT ('encounter.own' = ANY(abilities)) AND EXISTS (
      SELECT 1 FROM public.membership_role mr JOIN public.appointment a
        ON (a.organization_id,a.professional_id) = (mr.organization_id,mr.membership_id)
      WHERE mr.organization_id = target AND mr.role_id = lookup AND a.starts_at > statement_timestamp()
        AND a.status IN ('pending','confirmed') AND NOT EXISTS (
          SELECT 1 FROM public.membership_role other JOIN public.role_permission rp
            ON (rp.organization_id,rp.role_id) = (other.organization_id,other.role_id)
          WHERE other.organization_id = target AND other.membership_id = mr.membership_id
            AND other.role_id <> lookup AND rp.permission = 'encounter.own'
        )
    ) THEN RETURN NULL; END IF;
    UPDATE public.organization_role SET name = btrim(name_value)
      WHERE organization_id = target AND id = lookup AND left(code,7) = 'custom_' RETURNING id INTO saved;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  DELETE FROM public.role_permission WHERE organization_id = target AND role_id = saved;
  INSERT INTO public.role_permission (organization_id,role_id,permission)
    SELECT target,saved,allowed FROM (SELECT DISTINCT unnest(abilities || 'organization.view'::text) allowed) AS grants;
  INSERT INTO public.audit_event (organization_id,actor_id,action,resource_id,correlation_id)
    VALUES (target,actor,'clinic.team.role.saved',saved,correlation);
  RETURN saved;
END $$;

CREATE FUNCTION vista_private.clinic_save_team_member(target uuid, lookup uuid, active_value boolean, professional_value boolean,
  assignments uuid[], correlation uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
BEGIN
  IF target <> vista_private.organization_id() OR NOT vista_private.can_manage_team(target,actor) OR cardinality(assignments) NOT BETWEEN 1 AND 10
    OR NOT EXISTS (SELECT FROM public.membership WHERE organization_id = target AND id = lookup AND user_id <> actor)
    OR EXISTS (SELECT FROM public.membership_role mr JOIN public.organization_role r ON (r.organization_id,r.id) = (mr.organization_id,mr.role_id)
      WHERE mr.organization_id = target AND mr.membership_id = lookup AND r.code = 'owner')
    OR EXISTS (SELECT unnest(assignments) EXCEPT SELECT id FROM public.organization_role WHERE organization_id = target AND code <> 'owner')
  THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target::text,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('team:' || target::text,0));
  IF professional_value AND NOT EXISTS (SELECT FROM public.role_permission
    WHERE organization_id = target AND role_id = ANY(assignments) AND permission = 'encounter.own')
  THEN RETURN false; END IF;
  IF (NOT active_value OR NOT professional_value) AND EXISTS (
    SELECT FROM public.appointment WHERE organization_id = target AND professional_id = lookup
      AND ends_at > statement_timestamp() AND status IN ('pending','confirmed')
  ) THEN RETURN false; END IF;

  UPDATE public.membership SET status = CASE WHEN active_value THEN 'active'::public.membership_status ELSE 'inactive'::public.membership_status END
    WHERE organization_id = target AND id = lookup;
  DELETE FROM public.membership_role WHERE organization_id = target AND membership_id = lookup AND NOT role_id = ANY(assignments);
  INSERT INTO public.membership_role (organization_id,membership_id,role_id)
    SELECT target,lookup,value FROM unnest(assignments) value ON CONFLICT DO NOTHING;
  IF professional_value THEN
    INSERT INTO public.clinic_professional (organization_id,membership_id,active) VALUES (target,lookup,true)
      ON CONFLICT (organization_id,membership_id) DO UPDATE SET active = true;
  ELSE
    UPDATE public.clinic_professional SET active = false WHERE organization_id = target AND membership_id = lookup;
  END IF;
  INSERT INTO public.audit_event (organization_id,actor_id,action,resource_id,correlation_id)
    VALUES (target,actor,'clinic.team.membership.saved',lookup,correlation);
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.can_manage_team(uuid,uuid), vista_private.staff_inviter(uuid,uuid,text),
  vista_private.clinic_team_view(uuid), vista_private.clinic_save_role(uuid,uuid,text,text[],uuid),
  vista_private.clinic_save_team_member(uuid,uuid,boolean,boolean,uuid[],uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.staff_inviter(uuid,uuid,text), vista_private.clinic_team_view(uuid),
  vista_private.clinic_save_role(uuid,uuid,text,text[],uuid),
  vista_private.clinic_save_team_member(uuid,uuid,boolean,boolean,uuid[],uuid) TO vista_app;

CREATE OR REPLACE FUNCTION vista_private.clinic_save_role(target uuid, lookup uuid, name_value text, abilities text[], correlation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  saved uuid;
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.can_manage_team(target,actor)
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

CREATE OR REPLACE FUNCTION vista_private.clinic_save_team_member(target uuid, lookup uuid, active_value boolean, professional_value boolean,
  assignments uuid[], correlation uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.can_manage_team(target,actor) OR cardinality(assignments) NOT BETWEEN 1 AND 10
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

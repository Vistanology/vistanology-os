DO $$
DECLARE
  table_name text;
  tenant_expression text := 'organization_id = vista_private.organization_id() AND vista_private.has_active_vista_saude(organization_id)';
  writer_expression text := 'vista_private.has_organization_permission(organization_id, vista_private.actor_id(), ''clinic.configure'')';
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'clinic_settings', 'clinic_specialty', 'clinic_team_plan', 'clinic_professional', 'clinic_service'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO vista_app', table_name);
    EXECUTE format('CREATE POLICY clinic_read ON %I FOR SELECT TO vista_app USING (%s)', table_name, tenant_expression);
    EXECUTE format('CREATE POLICY clinic_insert ON %I FOR INSERT TO vista_app WITH CHECK (%s AND %s)', table_name, tenant_expression, writer_expression);
    EXECUTE format('CREATE POLICY clinic_update ON %I FOR UPDATE TO vista_app USING (%s AND %s) WITH CHECK (%s AND %s)',
      table_name, tenant_expression, writer_expression, tenant_expression, writer_expression);
  END LOOP;
END $$;

CREATE FUNCTION vista_private.add_professional_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (
    SELECT FROM public.organization_role WHERE organization_id = NEW.organization_id
      AND id = NEW.role_id AND code = 'professional'
  ) THEN
    INSERT INTO public.clinic_professional (organization_id, membership_id)
      VALUES (NEW.organization_id, NEW.membership_id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION vista_private.add_professional_profile() FROM PUBLIC;
CREATE TRIGGER membership_professional_profile AFTER INSERT ON membership_role
FOR EACH ROW EXECUTE FUNCTION vista_private.add_professional_profile();

INSERT INTO clinic_professional (organization_id, membership_id)
SELECT mr.organization_id, mr.membership_id FROM membership_role AS mr
JOIN organization_role AS r ON r.organization_id = mr.organization_id AND r.id = mr.role_id
WHERE r.code = 'professional'
ON CONFLICT DO NOTHING;

CREATE FUNCTION vista_private.clinic_professionals(target uuid)
RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.membership_id, u.name
  FROM public.clinic_professional AS p
  JOIN public.membership AS m ON m.organization_id = p.organization_id AND m.id = p.membership_id
  JOIN public.auth_user AS u ON u.id = m.user_id
  WHERE p.organization_id = target AND p.active AND m.status = 'active'
    AND target = vista_private.organization_id()
    AND vista_private.has_active_vista_saude(target)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), 'clinic.professionals.view')
  ORDER BY u.name, p.membership_id
$$;
REVOKE ALL ON FUNCTION vista_private.clinic_professionals(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.clinic_professionals(uuid) TO vista_app;

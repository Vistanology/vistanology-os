DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['insurance_provider', 'insurance_plan', 'insurance_eligibility'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO vista_app', table_name);
    EXECUTE format('CREATE POLICY read_insurance ON %I FOR SELECT TO vista_app USING (
      vista_private.can_manage_appointments(organization_id) OR vista_private.can_configure_clinic(organization_id)
    )', table_name);
    EXECUTE format('CREATE POLICY configure_insurance ON %I TO vista_app
      USING (vista_private.can_configure_clinic(organization_id))
      WITH CHECK (vista_private.can_configure_clinic(organization_id))', table_name);
  END LOOP;
END $$;

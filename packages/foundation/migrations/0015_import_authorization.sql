ALTER TABLE patient_import ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_import FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (matrix, result) ON patient_import TO vista_app;

CREATE POLICY maintenance ON patient_import TO vista_migrate USING (true) WITH CHECK (true);
CREATE POLICY patient_import_scope ON patient_import TO vista_app USING (
  organization_id = vista_private.organization_id() AND created_by = vista_private.actor_id()
  AND vista_private.has_active_vista_saude(organization_id)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'patient.import')
) WITH CHECK (
  organization_id = vista_private.organization_id() AND created_by = vista_private.actor_id()
  AND vista_private.has_active_vista_saude(organization_id)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'patient.import')
);

CREATE FUNCTION vista_private.clear_expired_patient_imports() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  cleared integer;
BEGIN
  UPDATE public.patient_import SET matrix = NULL WHERE matrix IS NOT NULL AND expires_at <= statement_timestamp();
  GET DIAGNOSTICS cleared = ROW_COUNT;
  RETURN cleared;
END
$$;
REVOKE ALL ON FUNCTION vista_private.clear_expired_patient_imports() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.clear_expired_patient_imports() TO vista_worker;

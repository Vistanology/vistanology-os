ALTER TABLE patient ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON patient TO vista_app;

CREATE POLICY maintenance ON patient TO vista_migrate USING (true) WITH CHECK (true);
CREATE POLICY read_patients ON patient FOR SELECT TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.has_active_vista_saude(organization_id)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'patient.read')
);
CREATE POLICY write_patients ON patient FOR INSERT TO vista_app WITH CHECK (
  organization_id = vista_private.organization_id() AND vista_private.has_active_vista_saude(organization_id)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'patient.write')
);
CREATE POLICY update_patients ON patient FOR UPDATE TO vista_app USING (
  organization_id = vista_private.organization_id() AND vista_private.has_active_vista_saude(organization_id)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'patient.write')
) WITH CHECK (
  organization_id = vista_private.organization_id() AND vista_private.has_active_vista_saude(organization_id)
  AND vista_private.has_organization_permission(organization_id, vista_private.actor_id(), 'patient.write')
);

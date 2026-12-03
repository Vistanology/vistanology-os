-- The selected organization is transaction-local. Check its entitlement and
-- the actor's permission once per statement, while matching every row to it.
ALTER POLICY read_patients ON public.patient USING (
  organization_id = (SELECT vista_private.organization_id())
  AND (
    SELECT vista_private.has_active_vista_saude(vista_private.organization_id())
      AND vista_private.has_organization_permission(
        vista_private.organization_id(), vista_private.actor_id(), 'patient.read'
      )
  )
);

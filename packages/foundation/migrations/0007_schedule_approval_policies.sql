CREATE FUNCTION vista_private.owns_professional(target uuid, member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id() AND EXISTS (
    SELECT FROM public.clinic_professional AS p
    JOIN public.membership AS m ON m.organization_id = p.organization_id AND m.id = p.membership_id
    WHERE p.organization_id = target AND p.membership_id = member AND p.active
      AND m.user_id = vista_private.actor_id() AND m.status = 'active'
  )
$$;

CREATE FUNCTION vista_private.schedule_policy(target uuid) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT COALESCE((SELECT schedule_changes FROM public.clinic_settings WHERE organization_id = target), 'review')
$$;

CREATE FUNCTION vista_private.can_review_schedule(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id()
    AND vista_private.has_active_vista_saude(target)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), 'clinic.schedule.review')
$$;

CREATE FUNCTION vista_private.can_request_schedule(target uuid, member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id()
    AND vista_private.has_active_vista_saude(target)
    AND vista_private.owns_professional(target, member)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), 'clinic.schedule.request')
$$;

CREATE FUNCTION vista_private.professional_is_active(target uuid, member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.can_review_schedule(target) AND EXISTS (
    SELECT FROM public.clinic_professional AS p
    JOIN public.membership AS m ON m.organization_id = p.organization_id AND m.id = p.membership_id
    WHERE p.organization_id = target AND p.membership_id = member AND p.active AND m.status = 'active'
  )
$$;
REVOKE ALL ON FUNCTION vista_private.professional_is_active(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.professional_is_active(uuid, uuid) TO vista_app;

ALTER TABLE clinic_professional_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_professional_hours FORCE ROW LEVEL SECURITY;
ALTER TABLE clinic_schedule_change ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_schedule_change FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON clinic_professional_hours, clinic_schedule_change TO vista_app;

CREATE POLICY maintenance ON clinic_professional_hours TO vista_migrate USING (true) WITH CHECK (true);
CREATE POLICY maintenance ON clinic_schedule_change TO vista_migrate USING (true) WITH CHECK (true);

CREATE POLICY read_professional_hours ON clinic_professional_hours FOR SELECT TO vista_app USING (
  vista_private.can_review_schedule(organization_id)
  OR vista_private.can_request_schedule(organization_id, membership_id)
);
CREATE POLICY write_hours ON clinic_professional_hours TO vista_app USING (
  vista_private.can_review_schedule(organization_id)
  OR (vista_private.can_request_schedule(organization_id, membership_id)
    AND vista_private.schedule_policy(organization_id) = 'immediate')
) WITH CHECK (
  vista_private.can_review_schedule(organization_id)
  OR (vista_private.can_request_schedule(organization_id, membership_id)
    AND vista_private.schedule_policy(organization_id) = 'immediate')
);

CREATE POLICY read_schedule_change ON clinic_schedule_change FOR SELECT TO vista_app USING (
  vista_private.can_review_schedule(organization_id)
  OR (requested_by = vista_private.actor_id() AND vista_private.can_request_schedule(organization_id, membership_id))
);
CREATE POLICY request_schedule_change ON clinic_schedule_change FOR INSERT TO vista_app WITH CHECK (
  requested_by = vista_private.actor_id() AND vista_private.can_request_schedule(organization_id, membership_id)
  AND (
    (status = 'pending' AND vista_private.schedule_policy(organization_id) = 'review')
    OR (status = 'approved' AND decided_by = requested_by AND vista_private.schedule_policy(organization_id) = 'immediate')
  )
);
CREATE POLICY decide_schedule_change ON clinic_schedule_change FOR UPDATE TO vista_app
USING (status = 'pending' AND vista_private.can_review_schedule(organization_id))
WITH CHECK (status IN ('approved', 'rejected') AND decided_by = vista_private.actor_id()
  AND vista_private.can_review_schedule(organization_id));

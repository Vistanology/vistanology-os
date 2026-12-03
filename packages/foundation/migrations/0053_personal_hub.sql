-- Personal feed: only the signed-in actor, active clinic access, and metadata.
CREATE FUNCTION vista_private.personal_hub() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH allowed AS MATERIALIZED (
    SELECT o.id, o.name FROM public.organization o
    WHERE vista_private.has_organization_permission(o.id, vista_private.actor_id(), 'organization.view')
      AND vista_private.has_active_vista_saude(o.id)
  ), notices AS (
    SELECT n.id, n.organization_id, o.name AS organization_name, n.category, n.event,
      n.resource_id, n.created_at, n.read_at
    FROM public.staff_notice n JOIN allowed o ON o.id = n.organization_id
    WHERE n.user_id = vista_private.actor_id()
    ORDER BY n.created_at DESC, n.id DESC LIMIT 6
  ), activity AS (
    SELECT a.id, a.organization_id, o.name AS organization_name, a.action, a.created_at
    FROM public.audit_event a JOIN allowed o ON o.id = a.organization_id
    WHERE a.actor_id = vista_private.actor_id() AND a.actor_kind = 'account'
    ORDER BY a.created_at DESC, a.id DESC LIMIT 6
  )
  SELECT jsonb_build_object(
    'unread', (SELECT count(*) FROM public.staff_notice n JOIN allowed o ON o.id = n.organization_id
      WHERE n.user_id = vista_private.actor_id() AND n.read_at IS NULL),
    'notices', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'organizationId', organization_id, 'organizationName', organization_name,
      'category', category, 'event', event, 'resourceId', resource_id,
      'createdAt', created_at, 'readAt', read_at) ORDER BY created_at DESC, id DESC) FROM notices), '[]'::jsonb),
    'activity', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'organizationId', organization_id, 'organizationName', organization_name,
      'action', action, 'createdAt', created_at) ORDER BY created_at DESC, id DESC) FROM activity), '[]'::jsonb)
  )
$$;
REVOKE ALL ON FUNCTION vista_private.personal_hub() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.personal_hub() TO vista_app;

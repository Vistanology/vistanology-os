CREATE FUNCTION vista_private.personal_notices(category_filter text, organization_filter uuid, page_number integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH allowed AS MATERIALIZED (
    SELECT o.id, o.name FROM public.organization o
    WHERE vista_private.has_organization_permission(o.id, vista_private.actor_id(), 'organization.view')
      AND vista_private.has_active_vista_saude(o.id)
  ), matched AS MATERIALIZED (
    SELECT n.id, n.organization_id, o.name AS organization_name, n.category, n.event,
      n.resource_id, n.created_at, n.read_at
    FROM public.staff_notice n JOIN allowed o ON o.id = n.organization_id
    WHERE n.user_id = vista_private.actor_id()
      AND (category_filter IS NULL OR n.category = category_filter)
      AND (organization_filter IS NULL OR n.organization_id = organization_filter)
  ), page AS (
    SELECT * FROM matched ORDER BY created_at DESC, id DESC LIMIT 30 OFFSET (page_number - 1) * 30
  )
  SELECT CASE WHEN page_number BETWEEN 1 AND 100000 THEN jsonb_build_object(
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'organizationId', organization_id, 'organizationName', organization_name,
      'category', category, 'event', event, 'resourceId', resource_id,
      'createdAt', created_at, 'readAt', read_at) ORDER BY created_at DESC, id DESC) FROM page), '[]'::jsonb),
    'matched', (SELECT count(*) FROM matched), 'unread', (SELECT count(*) FROM matched WHERE read_at IS NULL),
    'page', page_number, 'hasNext', (SELECT count(*) > page_number::bigint * 30 FROM matched)
  ) ELSE NULL END
$$;
REVOKE ALL ON FUNCTION vista_private.personal_notices(text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.personal_notices(text, uuid, integer) TO vista_app;
--> statement-breakpoint
CREATE FUNCTION vista_private.personal_invitation_history()
RETURNS TABLE (id uuid, organization_name text, role_name text, status text, occurred_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.id, o.name, r.name,
    CASE WHEN i.accepted_at IS NOT NULL THEN 'accepted' ELSE 'expired' END,
    coalesce(i.accepted_at, i.expires_at)
  FROM public.organization_invitation i JOIN public.auth_user u ON lower(u.email) = i.email
    JOIN public.organization o ON o.id = i.organization_id
    JOIN public.organization_role r ON r.organization_id = i.organization_id AND r.id = i.role_id
  WHERE u.id = vista_private.actor_id() AND u.email_verified
    AND ((i.accepted_at IS NOT NULL AND i.accepted_by = u.id)
      OR (i.accepted_at IS NULL AND i.expires_at <= statement_timestamp()))
  ORDER BY coalesce(i.accepted_at, i.expires_at) DESC, i.id DESC LIMIT 100
$$;
REVOKE ALL ON FUNCTION vista_private.personal_invitation_history() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.personal_invitation_history() TO vista_app;

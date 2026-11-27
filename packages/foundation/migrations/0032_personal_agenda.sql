CREATE FUNCTION vista_private.personal_agenda()
RETURNS TABLE (id uuid, organization_id uuid, name text, time_zone text, service text, starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.id, o.id, o.name, o.time_zone, a.service_label, a.starts_at, a.ends_at
  FROM public.appointment a JOIN public.organization o ON o.id = a.organization_id
  WHERE a.professional_user_id = vista_private.actor_id()
    AND a.starts_at >= statement_timestamp() AND a.starts_at < statement_timestamp() + interval '90 days'
    AND a.status = 'confirmed' AND vista_private.has_active_vista_saude(o.id)
    AND vista_private.has_organization_permission(o.id, vista_private.actor_id(), 'encounter.own')
  ORDER BY a.starts_at, a.id LIMIT 100
$$;
REVOKE ALL ON FUNCTION vista_private.personal_agenda() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.personal_agenda() TO vista_app;

CREATE FUNCTION vista_private.platform_summary_filtered(lookup text, selected uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE result jsonb;
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  WITH matches AS MATERIALIZED (
    SELECT o.id, o.name, o.id = selected AS chosen,
      jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name, 'category', o.category, 'status', o.status, 'timeZone', o.time_zone,
        'users', l.max_users, 'professionals', l.max_professionals,
        'features', coalesce((SELECT jsonb_object_agg(f.name, f.enabled) FROM public.commercial_feature f WHERE f.organization_id = o.id), '{}'::jsonb)) AS item
    FROM public.organization o LEFT JOIN public.commercial_limit l ON l.organization_id = o.id
    WHERE coalesce(lookup, '') = '' OR strpos(lower(o.name || ' ' || o.slug), lower(lookup)) > 0 OR o.id = selected
    ORDER BY (o.id = selected) DESC NULLS LAST, o.name, o.id LIMIT 501
  )
  SELECT jsonb_build_object(
    'organizations', coalesce((SELECT jsonb_agg(item ORDER BY chosen DESC NULLS LAST, name, id) FROM
      (SELECT * FROM matches ORDER BY chosen DESC NULLS LAST, name, id LIMIT 500) page), '[]'::jsonb),
    'truncated', (SELECT count(*) > 500 FROM matches)
  ) INTO result;
  RETURN vista_private.platform_summary() || result;
END;
$$;
REVOKE ALL ON FUNCTION vista_private.platform_summary_filtered(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.platform_summary_filtered(text, uuid) TO vista_app;

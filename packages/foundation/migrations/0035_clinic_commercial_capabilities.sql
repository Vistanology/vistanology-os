CREATE FUNCTION vista_private.clinic_can_manage_commercial(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.clinic_commercial_member(target)
$$;
REVOKE ALL ON FUNCTION vista_private.clinic_can_manage_commercial(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.clinic_can_manage_commercial(uuid) TO vista_app;

CREATE FUNCTION vista_private.agenda_work_hours(target uuid, selected_weekday integer)
RETURNS TABLE (professional_id uuid, opens_at time, closes_at time)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT h.membership_id, h.opens_at, h.closes_at
  FROM public.clinic_professional_hours h
  JOIN public.clinic_professional p ON (p.organization_id, p.membership_id) = (h.organization_id, h.membership_id) AND p.active
  WHERE h.organization_id = target AND h.weekday = selected_weekday
    AND vista_private.can_manage_appointments(target)
$$;
REVOKE ALL ON FUNCTION vista_private.agenda_work_hours(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.agenda_work_hours(uuid, integer) TO vista_app;

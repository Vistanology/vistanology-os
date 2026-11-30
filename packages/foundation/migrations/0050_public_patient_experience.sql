-- Published metadata only: prices, private contact data and clinical records stay private.
CREATE OR REPLACE FUNCTION vista_private.public_catalog(lookup text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'name', ctx.clinic_name, 'timeZone', ctx.zone, 'careMode', ctx.care_mode,
    'today', (statement_timestamp() AT TIME ZONE ctx.zone)::date::text,
    'policy', (SELECT jsonb_build_object('approval', ctx.approval, 'approvalWorkMinutes', s.approval_work_minutes,
      'selfServiceCutoffHours', s.self_service_cutoff_hours) FROM public.public_booking_settings s WHERE s.organization_id = ctx.tenant),
    'branding', (SELECT jsonb_build_object('accentColor', s.accent_color, 'logoImage', s.logo_image)
      FROM public.clinic_settings s WHERE s.organization_id = ctx.tenant),
    'services', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('serviceId', s.id, 'service', s.name, 'durationMinutes', s.duration_minutes,
        'professionalId', p.membership_id, 'professional', u.name) ORDER BY s.name, u.name, s.id, p.membership_id)
      FROM public.professional_service ps
      JOIN public.clinic_service s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id AND p.active
      JOIN public.membership m ON m.organization_id = p.organization_id AND m.id = p.membership_id AND m.status = 'active'
      JOIN public.auth_user u ON u.id = m.user_id
      WHERE ps.organization_id = ctx.tenant AND ps.active AND ps.public_enabled
    ), '[]'::jsonb),
    'insurance', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('planId', p.id, 'plan', p.name, 'provider', o.name,
        'serviceId', e.service_id, 'professionalId', e.professional_id, 'authorizationRequired', e.authorization_required)
        ORDER BY o.name, p.name, p.id, e.service_id, e.professional_id)
      FROM public.insurance_eligibility e
      JOIN public.insurance_plan p ON p.organization_id = e.organization_id AND p.id = e.plan_id AND p.active
      JOIN public.insurance_provider o ON o.organization_id = p.organization_id AND o.id = p.provider_id AND o.active
      JOIN public.professional_service ps ON ps.organization_id = e.organization_id AND ps.professional_id = e.professional_id
        AND ps.service_id = e.service_id AND ps.active AND ps.public_enabled
      JOIN public.clinic_service s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional pr ON pr.organization_id = ps.organization_id AND pr.membership_id = ps.professional_id AND pr.active
      JOIN public.membership m ON m.organization_id = pr.organization_id AND m.id = pr.membership_id AND m.status = 'active'
      WHERE e.organization_id = ctx.tenant AND e.active AND ctx.care_mode <> 'particular'
    ), '[]'::jsonb)
  ) FROM vista_private.public_context(lookup) ctx
$$;

CREATE FUNCTION vista_private.public_availability_days(lookup text, professional uuid, service uuid, requested_month date, plan uuid)
RETURNS TABLE (day text, available boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT to_char(requested_month + n, 'YYYY-MM-DD'),
    EXISTS (SELECT FROM vista_private.online_inventory(lookup, professional, service, requested_month + n, plan))
  FROM vista_private.public_context(lookup) ctx
  CROSS JOIN LATERAL generate_series(0, extract(day FROM requested_month + interval '1 month - 1 day')::integer - 1) n
  WHERE requested_month = date_trunc('month', requested_month)::date
    AND requested_month >= date_trunc('month', statement_timestamp() AT TIME ZONE ctx.zone)::date
    AND requested_month <= (statement_timestamp() AT TIME ZONE ctx.zone)::date + 366
    AND EXISTS (SELECT FROM public.professional_service ps
      JOIN public.clinic_service s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id AND p.active
      JOIN public.membership m ON m.organization_id = p.organization_id AND m.id = p.membership_id AND m.status = 'active'
      WHERE ps.organization_id = ctx.tenant AND ps.professional_id = professional AND ps.service_id = service AND ps.active AND ps.public_enabled)
  ORDER BY 1
$$;
REVOKE ALL ON FUNCTION vista_private.public_availability_days(text,uuid,uuid,date,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.public_availability_days(text,uuid,uuid,date,uuid) TO vista_app;

CREATE OR REPLACE FUNCTION vista_private.public_reservation(token_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'clinic', o.name, 'service', a.service_label, 'professional', u.name, 'timeZone', o.time_zone,
    'startsAt', a.starts_at, 'endsAt', a.ends_at, 'approvalDeadline', a.approval_deadline,
    'insurance', CASE WHEN ip.id IS NOT NULL THEN jsonb_build_object('plan', ip.name, 'provider', provider.name) ELSE NULL END,
    'branding', jsonb_build_object('accentColor', c.accent_color, 'logoImage', c.logo_image),
    'selfServiceCutoffHours', COALESCE(s.self_service_cutoff_hours, 48),
    'status', CASE WHEN a.status = 'pending' AND a.approval_deadline <= statement_timestamp() THEN 'expired' ELSE a.status::text END,
    'attendanceConfirmed', EXISTS (SELECT FROM public.appointment_presence presence
      WHERE presence.organization_id = a.organization_id AND presence.appointment_id = a.id AND presence.confirmed_at >= (
        SELECT COALESCE(max(h.recorded_at), a.created_at) FROM public.appointment_history h
        WHERE h.organization_id = a.organization_id AND h.appointment_id = a.id AND h.action = 'rescheduled')),
    'canConfirmAttendance', a.status = 'confirmed' AND a.starts_at > statement_timestamp(),
    'whatsappAllowed', p.whatsapp_allowed,
    'canCancel', a.status IN ('pending', 'confirmed')
      AND (a.status <> 'pending' OR a.approval_deadline > statement_timestamp())
      AND a.starts_at > statement_timestamp() + make_interval(hours => COALESCE(s.self_service_cutoff_hours, 48))
  )
  FROM public.appointment a JOIN public.organization o ON o.id = a.organization_id
  JOIN public.patient p ON p.organization_id = a.organization_id AND p.id = a.patient_id
  JOIN public.membership m ON m.organization_id = a.organization_id AND m.id = a.professional_id
  JOIN public.auth_user u ON u.id = m.user_id
  LEFT JOIN public.clinic_settings c ON c.organization_id = a.organization_id
  LEFT JOIN public.public_booking_settings s ON s.organization_id = a.organization_id
  LEFT JOIN public.insurance_plan ip ON ip.organization_id = a.organization_id AND ip.id = a.insurance_plan_id
  LEFT JOIN public.insurance_provider provider ON provider.organization_id = ip.organization_id AND provider.id = ip.provider_id
  WHERE a.manage_hash = token_hash AND a.manage_expires_at > statement_timestamp()
$$;

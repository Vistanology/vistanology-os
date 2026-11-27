CREATE OR REPLACE FUNCTION vista_private.public_catalog(lookup text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'name', ctx.clinic_name, 'timeZone', ctx.zone, 'careMode', ctx.care_mode,
    'branding', (SELECT jsonb_build_object('accentColor', settings.accent_color, 'logoImage', settings.logo_image) FROM public.clinic_settings settings WHERE settings.organization_id = ctx.tenant),
    'services', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('serviceId', s.id, 'service', s.name, 'professionalId', p.membership_id, 'professional', u.name)
        ORDER BY s.name, u.name, s.id, p.membership_id)
      FROM public.professional_service AS ps
      JOIN public.clinic_service AS s ON s.organization_id = ps.organization_id AND s.id = ps.service_id AND s.active
      JOIN public.clinic_professional AS p ON p.organization_id = ps.organization_id AND p.membership_id = ps.professional_id AND p.active
      JOIN public.membership AS m ON m.organization_id = p.organization_id AND m.id = p.membership_id AND m.status = 'active'
      JOIN public.auth_user AS u ON u.id = m.user_id
      WHERE ps.organization_id = ctx.tenant AND ps.active AND ps.public_enabled
    ), '[]'::jsonb),
    'insurance', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('planId', p.id, 'plan', p.name, 'provider', o.name, 'serviceId', e.service_id,
        'professionalId', e.professional_id) ORDER BY o.name, p.name, p.id)
      FROM public.insurance_eligibility AS e
      JOIN public.insurance_plan AS p ON p.organization_id = e.organization_id AND p.id = e.plan_id AND p.active
      JOIN public.insurance_provider AS o ON o.organization_id = p.organization_id AND o.id = p.provider_id AND o.active
      JOIN public.professional_service AS ps ON ps.organization_id = e.organization_id AND ps.professional_id = e.professional_id
        AND ps.service_id = e.service_id AND ps.active AND ps.public_enabled
      WHERE e.organization_id = ctx.tenant AND e.active AND ctx.care_mode <> 'particular'
    ), '[]'::jsonb)
  )
  FROM vista_private.public_context(lookup) AS ctx
$$;

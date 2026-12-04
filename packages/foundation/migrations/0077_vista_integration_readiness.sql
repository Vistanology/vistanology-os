CREATE FUNCTION vista_private.pay_integration_readiness(target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'finance.read') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'infinitepay',CASE
      WHEN EXISTS(SELECT FROM public.pay_connection WHERE organization_id=target AND provider='infinitepay' AND environment='production' AND enabled)
        THEN 'verification_pending'
      WHEN EXISTS(SELECT FROM public.pay_connection WHERE organization_id=target AND provider='infinitepay' AND environment='local' AND enabled)
        THEN 'simulated'
      ELSE 'unconfigured' END,
    'asaas',CASE
      WHEN EXISTS(SELECT FROM public.pay_connection WHERE organization_id=target AND provider='asaas' AND environment='sandbox' AND enabled)
        THEN 'sandbox' ELSE 'unconfigured' END,
    'whatsapp',CASE
      WHEN EXISTS(SELECT FROM public.whatsapp_binding WHERE organization_id=target AND environment='live' AND enabled)
        THEN 'verification_pending'
      WHEN EXISTS(SELECT FROM public.whatsapp_binding WHERE organization_id=target AND environment='local' AND enabled)
        THEN 'simulated'
      ELSE 'unconfigured' END,
    'simulatedPayments',EXISTS(SELECT FROM public.pay_connection WHERE organization_id=target AND provider='simulated' AND enabled)
  );
END $$;
REVOKE ALL ON FUNCTION vista_private.pay_integration_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_integration_readiness(uuid) TO vista_app;

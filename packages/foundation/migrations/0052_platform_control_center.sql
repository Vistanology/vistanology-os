-- Commercial and operational aggregates. No clinic-private records or event payloads.
CREATE OR REPLACE FUNCTION vista_private.platform_queue_diagnostics() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  RETURN (SELECT jsonb_build_object(
    'capturedAt', statement_timestamp(),
    'pending', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL),
    'scheduled', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at > statement_timestamp() AND coalesce(lease_until <= statement_timestamp(), true)),
    'due', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at <= statement_timestamp() AND coalesce(lease_until <= statement_timestamp(), true)),
    'leased', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND lease_until > statement_timestamp()),
    'retrying', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND last_failure IS NOT NULL AND coalesce(lease_until <= statement_timestamp(), true)),
    'delayed', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at < statement_timestamp() - interval '5 minutes' AND coalesce(lease_until <= statement_timestamp(), true)),
    'failed', count(*) FILTER (WHERE failed_at IS NOT NULL),
    'completed', count(*) FILTER (WHERE completed_at IS NOT NULL),
    'inconsistent', count(*) FILTER (WHERE completed_at IS NOT NULL AND failed_at IS NOT NULL),
    'oldestDueAt', min(available_at) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at <= statement_timestamp() AND coalesce(lease_until <= statement_timestamp(), true)),
    'oldestDueAgeSeconds', coalesce(max(extract(epoch FROM statement_timestamp() - available_at)) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at <= statement_timestamp() AND coalesce(lease_until <= statement_timestamp(), true)), 0)
  ) FROM public.outbox_event);
END;
$$;
REVOKE ALL ON FUNCTION vista_private.platform_queue_diagnostics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.platform_queue_diagnostics() TO vista_app;
--> statement-breakpoint
CREATE FUNCTION vista_private.platform_control_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'capturedAt', statement_timestamp(),
    'organizations', (SELECT jsonb_build_object('total', count(*), 'active', count(*) FILTER (WHERE status = 'active'),
      'suspended', count(*) FILTER (WHERE status = 'suspended'), 'closed', count(*) FILTER (WHERE status = 'closed')) FROM public.organization),
    'activeContracts', (SELECT count(*) FROM public.commercial_contract WHERE status = 'active' AND starts_at <= statement_timestamp() AND (ends_at IS NULL OR ends_at > statement_timestamp())),
    'openSupport', (SELECT count(*) FROM public.commercial_support_ticket WHERE status = 'open'),
    'administrativePaymentsCents', (SELECT coalesce(sum(amount_cents::bigint), 0) FROM public.subscription_payment),
    'products', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name,
      'contracts', (SELECT count(*) FROM public.commercial_contract c WHERE c.product = p.code),
      'enabledOrganizations', (SELECT count(*) FROM public.product_entitlement e JOIN public.commercial_contract c
        ON (c.organization_id,c.product,c.id) = (e.organization_id,e.product,e.contract_id)
        JOIN public.organization o ON o.id = e.organization_id
        WHERE e.product = p.code AND e.status = 'active' AND c.status = 'active' AND o.status = 'active'
          AND c.starts_at <= statement_timestamp() AND (c.ends_at IS NULL OR c.ends_at > statement_timestamp()))
    ) ORDER BY p.name, p.code), '[]'::jsonb) FROM public.product p),
    'queue', vista_private.platform_queue_diagnostics()
  );
END;
$$;
REVOKE ALL ON FUNCTION vista_private.platform_control_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.platform_control_overview() TO vista_app;
--> statement-breakpoint
CREATE FUNCTION vista_private.platform_control_page(filters jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  section_value text := filters->>'section';
  page_number integer := coalesce((filters->>'page')::integer, 1);
  search_value text := coalesce(filters->>'search', '');
  organization_filter uuid := nullif(filters->>'organizationId', '')::uuid;
  result jsonb;
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  IF section_value NOT IN ('contracts', 'payments', 'support', 'audit') OR section_value IS NULL
    OR page_number < 1 OR page_number > 100000 OR length(search_value) > 120 THEN RETURN NULL; END IF;
  WITH source AS (
    SELECT c.id, c.organization_id, p.name AS label, c.product, c.status::text AS status, c.starts_at AS at,
      t.monthly_cents::bigint AS amount_cents
    FROM public.commercial_contract c JOIN public.product p ON p.code = c.product
    LEFT JOIN public.commercial_terms t ON (t.organization_id,t.product,t.contract_id) = (c.organization_id,c.product,c.id)
    WHERE section_value = 'contracts'
    UNION ALL
    SELECT x.id, x.organization_id, x.kind, x.product, 'recorded', x.recorded_at, x.amount_cents::bigint
    FROM public.subscription_payment x WHERE section_value = 'payments'
    UNION ALL
    SELECT x.id, x.organization_id, x.title, NULL::text, x.status, x.created_at, NULL::bigint
    FROM public.commercial_support_ticket x WHERE section_value = 'support'
    UNION ALL
    SELECT x.id, x.organization_id, x.action, NULL::text, 'recorded', x.created_at, NULL::bigint
    FROM public.commercial_audit x WHERE section_value = 'audit'
  ), matched AS MATERIALIZED (
    SELECT x.*, o.name AS organization_name FROM source x JOIN public.organization o ON o.id = x.organization_id
    WHERE (organization_filter IS NULL OR x.organization_id = organization_filter)
      AND strpos(lower(o.name || ' ' || o.slug || ' ' || x.label), lower(search_value)) > 0
  ), page AS (
    SELECT * FROM matched ORDER BY at DESC, id LIMIT 50 OFFSET (page_number - 1) * 50
  )
  SELECT jsonb_build_object('items', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'organizationId', organization_id, 'organizationName', organization_name, 'label', label, 'product', product,
      'status', status, 'at', at, 'amountCents', amount_cents
    ) ORDER BY at DESC, id) FROM page), '[]'::jsonb),
    'pageInfo', jsonb_build_object('page', page_number, 'pageSize', 50, 'matched', (SELECT count(*) FROM matched),
      'hasNext', (SELECT count(*) > page_number::bigint * 50 FROM matched))) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION vista_private.platform_control_page(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.platform_control_page(jsonb) TO vista_app;

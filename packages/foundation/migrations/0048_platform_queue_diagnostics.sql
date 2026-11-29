-- Aggregate operational metadata only. No event identifiers, tenants or payloads.
CREATE FUNCTION vista_private.platform_queue_diagnostics() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT vista_private.platform_access() THEN RETURN NULL; END IF;
  RETURN (SELECT jsonb_build_object(
    'pending', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL),
    'scheduled', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at > statement_timestamp()),
    'due', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at <= statement_timestamp()),
    'leased', count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND lease_until > statement_timestamp()),
    'failed', count(*) FILTER (WHERE failed_at IS NOT NULL),
    'completed', count(*) FILTER (WHERE completed_at IS NOT NULL),
    'oldestDueAt', min(available_at) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at <= statement_timestamp())
  ) FROM public.outbox_event);
END;
$$;
REVOKE ALL ON FUNCTION vista_private.platform_queue_diagnostics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.platform_queue_diagnostics() TO vista_app;

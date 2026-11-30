CREATE OR REPLACE FUNCTION vista_private.financial_dashboard_page(target uuid, filters jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  page_number integer := coalesce((filters->>'page')::integer, 1);
  search_value text := coalesce(filters->>'search', '');
  payer_value text := coalesce(filters->>'payer', 'all');
  status_value text := coalesce(filters->>'status', 'all');
  from_day date := nullif(filters->>'dueFrom', '')::date;
  through_day date := nullif(filters->>'dueThrough', '')::date;
  patient_filter uuid := nullif(filters->>'patientId', '')::uuid;
  result jsonb;
BEGIN
  IF NOT vista_private.finance_access(target, 'finance.read') THEN RETURN NULL; END IF;
  IF page_number < 1 OR page_number > 100000 OR length(search_value) > 100
    OR payer_value NOT IN ('all', 'direct', 'insurance')
    OR status_value NOT IN ('all', 'Pendente', 'Recebido parcialmente', 'Recebido', 'Gratuito', 'Valor a definir')
    OR from_day > through_day THEN RETURN NULL; END IF;

  WITH ledger AS MATERIALIZED (
    SELECT obligation_id,
      coalesce(sum(amount_cents) FILTER (WHERE type = 'receipt'), 0)::bigint AS gross,
      coalesce(sum(amount_cents) FILTER (WHERE type = 'refund'), 0)::bigint AS refunded
    FROM public.financial_entry WHERE organization_id = target GROUP BY obligation_id
  ), matched AS MATERIALIZED (
    SELECT f.*, p.name AS patient, a.service_label AS service,
      coalesce(r.exam_review OR r.billing = 'review', false) AS review_required,
      coalesce(l.gross, 0) AS gross, coalesce(l.refunded, 0) AS refunded,
      coalesce(l.gross, 0) - coalesce(l.refunded, 0) AS net,
      CASE WHEN f.amount_cents IS NULL THEN 'Valor a definir'
        WHEN f.amount_cents = 0 THEN 'Gratuito'
        WHEN f.amount_cents = coalesce(l.gross, 0) - coalesce(l.refunded, 0) THEN 'Recebido'
        WHEN coalesce(l.gross, 0) - coalesce(l.refunded, 0) > 0 THEN 'Recebido parcialmente'
        ELSE 'Pendente' END AS payment_status
    FROM public.financial_obligation f
    JOIN public.appointment a ON a.organization_id = f.organization_id AND a.id = f.appointment_id
    JOIN public.patient p ON p.organization_id = a.organization_id AND p.id = a.patient_id
    LEFT JOIN ledger l ON l.obligation_id = f.id
    LEFT JOIN public.return_request r ON r.organization_id = a.organization_id AND r.booked_appointment_id = a.id
    WHERE f.organization_id = target AND (payer_value = 'all' OR f.payer = payer_value)
      AND (from_day IS NULL OR f.due_date >= from_day)
      AND (through_day IS NULL OR f.due_date <= through_day)
      AND (patient_filter IS NULL OR a.patient_id = patient_filter)
      AND strpos(lower(p.name), lower(search_value)) > 0
  ), scoped AS MATERIALIZED (
    SELECT * FROM matched WHERE status_value = 'all' OR payment_status = status_value
  ), page AS MATERIALIZED (
    SELECT * FROM scoped ORDER BY created_at DESC, id LIMIT 50 OFFSET (page_number - 1) * 50
  ), candidates AS MATERIALIZED (
    SELECT a.id, p.name AS patient, a.service_label AS service,
      coalesce(r.exam_review OR r.billing = 'review', false) AS review_required
    FROM public.appointment a
    JOIN public.patient p ON p.organization_id = a.organization_id AND p.id = a.patient_id
    LEFT JOIN public.return_request r ON r.organization_id = a.organization_id AND r.booked_appointment_id = a.id
    WHERE a.organization_id = target AND a.status = 'confirmed' AND a.starts_at > statement_timestamp()
      AND NOT EXISTS (SELECT FROM public.financial_obligation f WHERE f.organization_id = target AND f.appointment_id = a.id)
      AND (patient_filter IS NULL OR a.patient_id = patient_filter)
      AND strpos(lower(p.name), lower(search_value)) > 0
    ORDER BY a.starts_at, a.id LIMIT 50
  )
  SELECT jsonb_build_object(
    'pageInfo', jsonb_build_object('page', page_number, 'pageSize', 50, 'matched', (SELECT count(*) FROM scoped),
      'hasNext', (SELECT count(*) > page_number::bigint * 50 FROM scoped)),
    'summary', (SELECT jsonb_build_object(
      'expectedCents', coalesce(sum(expected_cents::bigint), 0),
      'billedCents', coalesce(sum(amount_cents::bigint), 0),
      'grossReceivedCents', coalesce(sum(gross), 0),
      'refundedCents', coalesce(sum(refunded), 0),
      'netReceivedCents', coalesce(sum(net), 0),
      'balanceCents', coalesce(sum(amount_cents::bigint - net) FILTER (WHERE amount_cents IS NOT NULL), 0),
      'unknownAmountCount', count(*) FILTER (WHERE amount_cents IS NULL)) FROM scoped),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'organizationId', organization_id, 'appointmentId', appointment_id, 'payer', payer,
      'expectedCents', expected_cents, 'amountCents', amount_cents, 'dueDate', due_date,
      'claimStage', claim_stage, 'claimRef', claim_ref, 'createdAt', created_at, 'completedAt', completed_at,
      'receivedCents', net, 'balanceCents', CASE WHEN amount_cents IS NULL THEN NULL ELSE amount_cents::bigint - net END
    ) ORDER BY created_at DESC, id) FROM page), '[]'::jsonb),
    'reservations', coalesce((SELECT jsonb_agg(item) FROM (
      SELECT jsonb_build_object('id', appointment_id, 'patient', patient, 'service', service, 'obligation_id', id, 'review_required', review_required) AS item FROM page
      UNION ALL
      SELECT jsonb_build_object('id', id, 'patient', patient, 'service', service, 'obligation_id', NULL, 'review_required', review_required) FROM candidates
    ) names), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION vista_private.financial_dashboard_page(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.financial_dashboard_page(uuid,jsonb) TO vista_app;

CREATE FUNCTION vista_private.build_monthly_report(target uuid, month_start date, justification text, correlation uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
  zone text;
  oldest date;
  month_end date;
  from_instant timestamptz;
  until_instant timestamptz;
  version_number integer;
  output_id uuid;
  snapshot jsonb;
BEGIN
  IF actor IS NOT NULL AND NOT vista_private.finance_access(target, 'report.rebuild') THEN RETURN NULL; END IF;
  IF actor IS NOT NULL AND length(btrim(coalesce(justification, ''))) NOT BETWEEN 8 AND 300 THEN RETURN NULL; END IF;
  SELECT o.time_zone, date_trunc('month', o.created_at AT TIME ZONE o.time_zone)::date
    INTO zone, oldest FROM public.organization o WHERE o.id = target AND vista_private.has_active_vista_saude(o.id);
  IF NOT FOUND OR month_start < oldest OR extract(day from month_start) <> 1
    OR month_start >= date_trunc('month', statement_timestamp() AT TIME ZONE zone)::date THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('monthly:' || target::text || ':' || month_start::text, 0));
  SELECT coalesce(max(revision), 0) + 1 INTO version_number
    FROM public.monthly_report WHERE organization_id = target AND period = month_start;
  IF actor IS NULL AND version_number > 1 THEN RETURN NULL; END IF;

  month_end := (month_start + interval '1 month')::date;
  from_instant := month_start::timestamp AT TIME ZONE zone;
  until_instant := month_end::timestamp AT TIME ZONE zone;

  WITH calendar AS (
    SELECT a.professional_user_id, a.status, a.ends_at - a.starts_at AS duration,
      a.insurance_plan_id IS NOT NULL AS insured,
      e.completed_at IS NOT NULL AS completed,
      n.appointment_id IS NOT NULL AS absent
    FROM public.appointment a
    LEFT JOIN public.administrative_encounter e ON (e.organization_id,e.appointment_id) = (a.organization_id,a.id)
    LEFT JOIN public.reception_no_show n ON (n.organization_id,n.appointment_id) = (a.organization_id,a.id)
    WHERE a.organization_id = target AND a.starts_at >= from_instant AND a.starts_at < until_instant
      AND a.status NOT IN ('expired', 'pending')
  ), professional_totals AS (
    SELECT u.name, count(*) FILTER (WHERE c.status = 'confirmed') AS booked,
      count(*) FILTER (WHERE c.completed) AS completed,
      coalesce(round(extract(epoch FROM sum(c.duration) FILTER (WHERE c.status = 'confirmed')) / 60), 0) AS minutes
    FROM calendar c JOIN public.auth_user u ON u.id = c.professional_user_id
    GROUP BY u.id, u.name
  ), charges AS (
    SELECT o.amount_cents, o.claim_stage, o.payer, coalesce((
      SELECT sum(CASE f.type WHEN 'receipt' THEN f.amount_cents ELSE -f.amount_cents END)
      FROM public.financial_entry f WHERE f.organization_id = target AND f.obligation_id = o.id AND f.effective_date < month_end
    ), 0) AS settled
    FROM public.financial_obligation o
    WHERE o.organization_id = target AND o.completed_at >= from_instant AND o.completed_at < until_instant
  )
  SELECT jsonb_build_object(
    'booked', count(*), 'completed', count(*) FILTER (WHERE completed),
    'cancelled', count(*) FILTER (WHERE status = 'cancelled'), 'absent', count(*) FILTER (WHERE absent),
    'direct', count(*) FILTER (WHERE completed AND NOT insured), 'insurance', count(*) FILTER (WHERE completed AND insured),
    'bookedMinutes', coalesce(round(extract(epoch FROM sum(duration) FILTER (WHERE status = 'confirmed')) / 60), 0),
    'newPatients', (SELECT count(*) FROM public.patient WHERE organization_id = target AND created_at >= from_instant AND created_at < until_instant),
    'returns', (SELECT count(*) FROM public.return_request WHERE organization_id = target AND created_at >= from_instant AND created_at < until_instant),
    'billedCents', (SELECT coalesce(sum(amount_cents), 0) FROM charges),
    'receivedCents', (SELECT coalesce(sum(CASE type WHEN 'receipt' THEN amount_cents ELSE -amount_cents END), 0)
      FROM public.financial_entry WHERE organization_id = target AND effective_date >= month_start AND effective_date < month_end),
    'pendingCents', (SELECT coalesce(sum(greatest(amount_cents - settled, 0)), 0) FROM charges),
    'unbilledInsuranceCents', (SELECT coalesce(sum(greatest(amount_cents - settled, 0)), 0)
      FROM charges WHERE payer = 'insurance' AND claim_stage = 'unbilled'),
    'professionals', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'name', name, 'booked', booked, 'completed', completed, 'bookedMinutes', minutes) ORDER BY name), '[]'::jsonb) FROM professional_totals)
  ) INTO snapshot FROM calendar;

  INSERT INTO public.monthly_report (organization_id, period, revision, time_zone, metrics, reason, created_by)
    VALUES (target, month_start, version_number, zone, snapshot, justification, actor) RETURNING id INTO output_id;
  INSERT INTO public.audit_event (organization_id, actor_id, actor_kind, action, resource_id, correlation_id)
    VALUES (target, actor, CASE WHEN actor IS NULL THEN 'system' ELSE 'account' END,
      CASE WHEN version_number = 1 THEN 'report.generated' ELSE 'report.rebuilt' END, output_id, correlation);
  RETURN output_id;
END $$;

CREATE FUNCTION vista_private.rebuild_monthly_report(target uuid, month_start date, justification text, correlation uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.build_monthly_report(target, month_start, justification, correlation)
  WHERE vista_private.actor_id() IS NOT NULL
$$;

CREATE FUNCTION vista_private.generate_due_monthly_report() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  next_report record;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('monthly:scheduler', 0)) THEN RETURN NULL; END IF;
  SELECT o.id, m.month_start::date AS period INTO next_report
    FROM public.organization o
    CROSS JOIN LATERAL generate_series(
      date_trunc('month', o.created_at AT TIME ZONE o.time_zone),
      date_trunc('month', statement_timestamp() AT TIME ZONE o.time_zone) - interval '1 month', interval '1 month'
    ) AS m(month_start)
    WHERE vista_private.has_active_vista_saude(o.id)
      AND NOT EXISTS (SELECT 1 FROM public.monthly_report r WHERE r.organization_id = o.id AND r.period = m.month_start::date)
    ORDER BY m.month_start, o.id LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('vista.actor_id', '', true);
  RETURN vista_private.build_monthly_report(next_report.id, next_report.period, NULL, gen_random_uuid());
END $$;

CREATE FUNCTION vista_private.cleanup_communication() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM public.staff_conversation_message WHERE created_at < statement_timestamp() - interval '365 days';
  DELETE FROM public.staff_notice WHERE created_at < statement_timestamp() - interval '365 days';
  DELETE FROM public.staff_notification WHERE created_at < statement_timestamp() - interval '365 days';
END $$;

REVOKE ALL ON FUNCTION vista_private.build_monthly_report(uuid, date, text, uuid),
  vista_private.rebuild_monthly_report(uuid, date, text, uuid), vista_private.generate_due_monthly_report(),
  vista_private.cleanup_communication() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.rebuild_monthly_report(uuid, date, text, uuid) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.generate_due_monthly_report(), vista_private.cleanup_communication() TO vista_worker;

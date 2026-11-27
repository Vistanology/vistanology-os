ALTER TABLE financial_obligation ADD CONSTRAINT financed_claim_requires_stage
  CHECK (payer <> 'insurance' OR claim_stage IS NOT NULL);

CREATE FUNCTION vista_private.finance_access(target uuid, capability text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT target = vista_private.organization_id() AND vista_private.has_active_vista_saude(target)
    AND vista_private.has_organization_permission(target, vista_private.actor_id(), capability)
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['financial_policy', 'financial_obligation', 'payment_method', 'financial_entry', 'financial_adjustment'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY maintenance ON %I TO vista_migrate USING (true) WITH CHECK (true)', table_name);
    EXECUTE format('GRANT SELECT ON %I TO vista_app', table_name);
    EXECUTE format('CREATE POLICY finance_read ON %I FOR SELECT TO vista_app
      USING (vista_private.finance_access(organization_id, ''finance.read''))', table_name);
  END LOOP;
END $$;
GRANT UPDATE (amount_cents, claim_stage, claim_ref) ON financial_obligation TO vista_app;
CREATE POLICY finance_adjust ON financial_obligation FOR UPDATE TO vista_app
  USING (vista_private.finance_access(organization_id, 'finance.adjust'))
  WITH CHECK (vista_private.finance_access(organization_id, 'finance.adjust'));
GRANT INSERT, UPDATE (active) ON payment_method TO vista_app;
GRANT INSERT, UPDATE (prepayment_allowed) ON financial_policy TO vista_app;
CREATE POLICY methods_configuration ON payment_method TO vista_app
  USING (vista_private.finance_access(organization_id, 'finance.adjust'))
  WITH CHECK (vista_private.finance_access(organization_id, 'finance.adjust'));
CREATE POLICY finance_configuration ON financial_policy TO vista_app
  USING (vista_private.finance_access(organization_id, 'finance.adjust'))
  WITH CHECK (vista_private.finance_access(organization_id, 'finance.adjust'));
GRANT INSERT ON financial_entry, financial_adjustment TO vista_app;
CREATE POLICY append_ledger ON financial_entry FOR INSERT TO vista_app WITH CHECK (
  actor_id = vista_private.actor_id() AND (
    (type = 'receipt' AND vista_private.finance_access(organization_id, 'finance.receive'))
    OR (type = 'refund' AND vista_private.finance_access(organization_id, 'finance.adjust'))
  )
);
CREATE POLICY append_financial_change ON financial_adjustment FOR INSERT TO vista_app WITH CHECK (
  actor_id = vista_private.actor_id() AND vista_private.finance_access(organization_id, 'finance.adjust')
);

CREATE FUNCTION vista_private.ensure_financial_obligation(target uuid, booking_id uuid, completed timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  booking public.appointment%ROWTYPE;
  price integer;
  billing text;
  exams boolean;
  charge integer;
  civil_day date;
  output_id uuid;
BEGIN
  SELECT a.* INTO booking FROM public.appointment AS a WHERE a.organization_id = target AND a.id = booking_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT s.price_cents INTO price FROM public.clinic_service AS s WHERE s.organization_id = target AND s.id = booking.service_id;
  SELECT r.billing, r.exam_review INTO billing, exams FROM public.return_request AS r
    WHERE r.organization_id = target AND r.booked_appointment_id = booking_id;
  SELECT (COALESCE(completed, booking.starts_at) AT TIME ZONE o.time_zone)::date INTO civil_day
    FROM public.organization AS o WHERE o.id = target;
  price := COALESCE(booking.insurance_amount_cents, price);
  IF billing = 'free' THEN charge := 0;
  ELSIF billing = 'review' OR exams THEN charge := NULL;
  ELSE charge := price; END IF;

  INSERT INTO public.financial_obligation (organization_id, appointment_id, payer, expected_cents, amount_cents, due_date, claim_stage, completed_at)
  VALUES (target, booking_id, CASE WHEN booking.insurance_plan_id IS NULL THEN 'direct' ELSE 'insurance' END, price, charge,
    civil_day + COALESCE(booking.insurance_expected_days, 0),
    CASE WHEN booking.insurance_plan_id IS NOT NULL THEN 'unbilled' END, completed)
  ON CONFLICT (organization_id, appointment_id) DO UPDATE SET
    completed_at = COALESCE(financial_obligation.completed_at, EXCLUDED.completed_at),
    due_date = CASE WHEN financial_obligation.completed_at IS NULL AND EXCLUDED.completed_at IS NOT NULL THEN EXCLUDED.due_date
      ELSE financial_obligation.due_date END
  RETURNING id INTO output_id;
  RETURN output_id;
END
$$;
REVOKE ALL ON FUNCTION vista_private.ensure_financial_obligation(uuid, uuid, timestamptz) FROM PUBLIC;

CREATE FUNCTION vista_private.generate_obligation_on_completion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL THEN
    PERFORM vista_private.ensure_financial_obligation(NEW.organization_id, NEW.appointment_id, NEW.completed_at);
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION vista_private.generate_obligation_on_completion() FROM PUBLIC;
CREATE TRIGGER obligation_after_encounter AFTER UPDATE OF completed_at ON administrative_encounter
  FOR EACH ROW EXECUTE FUNCTION vista_private.generate_obligation_on_completion();

SELECT vista_private.ensure_financial_obligation(e.organization_id, e.appointment_id, e.completed_at)
FROM administrative_encounter AS e WHERE e.completed_at IS NOT NULL;

CREATE FUNCTION vista_private.prepare_prepayment(target uuid, booking_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT vista_private.finance_access(target, 'finance.receive') THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target, 0));
  IF EXISTS (SELECT FROM public.financial_policy AS p WHERE p.organization_id = target AND NOT p.prepayment_allowed)
    OR NOT EXISTS (SELECT FROM public.appointment AS a
      WHERE a.organization_id = target AND a.id = booking_id AND a.status = 'confirmed') THEN RETURN NULL; END IF;
  RETURN vista_private.ensure_financial_obligation(target, booking_id, NULL);
END
$$;

CREATE FUNCTION vista_private.financial_booking_index(target uuid) RETURNS TABLE (
  id uuid, patient text, service text, starts_at timestamptz, status text, obligation_id uuid, review_required boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.id, p.name, a.service_label, a.starts_at, a.status::text, f.id,
    COALESCE(r.exam_review OR r.billing = 'review', false)
  FROM public.appointment AS a
  JOIN public.patient AS p ON p.organization_id = a.organization_id AND p.id = a.patient_id
  LEFT JOIN public.financial_obligation AS f ON f.organization_id = a.organization_id AND f.appointment_id = a.id
  LEFT JOIN public.return_request AS r ON r.organization_id = a.organization_id AND r.booked_appointment_id = a.id
  WHERE a.organization_id = target AND vista_private.finance_access(target, 'finance.read')
    AND (f.id IS NOT NULL OR (a.status = 'confirmed' AND a.starts_at > statement_timestamp()))
  ORDER BY (f.id IS NOT NULL) DESC, a.starts_at DESC
  LIMIT 200
$$;

REVOKE ALL ON FUNCTION vista_private.prepare_prepayment(uuid, uuid), vista_private.financial_booking_index(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.prepare_prepayment(uuid, uuid), vista_private.financial_booking_index(uuid) TO vista_app;

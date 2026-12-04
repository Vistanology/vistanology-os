CREATE OR REPLACE FUNCTION vista_private.pay_record_receipt(p public.pay_intent, c public.pay_connection, charge jsonb, trace uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  cents integer := (charge->>'amountCents')::integer;
  net integer := (charge->>'netCents')::integer;
  paid_at timestamptz := (charge->>'paidAt')::timestamptz;
  charge_id text := charge->>'id'; receipt text := charge->>'receiptRef';
  newly_recorded uuid; applied boolean := false; reason text;
BEGIN
  IF EXISTS(SELECT FROM public.pay_ledger l WHERE l.intent_id=p.id AND l.kind='receipt' AND l.charge_ref=charge_id
    AND (l.amount_cents<>cents OR l.movement_ref<>receipt)) THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'receipt_evidence_changed',trace);
    RETURN;
  END IF;
  INSERT INTO public.pay_ledger(organization_id,intent_id,charge_ref,movement_ref,kind,amount_cents,net_cents,provider_paid_at,provider_paid_date)
    VALUES (p.organization_id,p.id,charge_id,receipt,'receipt',cents,net,paid_at,(charge->>'paidDate')::date)
    ON CONFLICT DO NOTHING RETURNING id INTO newly_recorded;
  IF newly_recorded IS NULL THEN RETURN; END IF;
  IF p.provider_charge IS NULL THEN reason := 'unbound_receipt';
  ELSIF charge_id IS DISTINCT FROM p.provider_charge THEN reason := 'duplicate_charge';
  ELSIF cents<>p.expected_cents THEN reason := 'amount_mismatch';
  ELSIF paid_at>=p.hold_deadline THEN reason := 'late_receipt';
  ELSE
    applied := EXISTS(SELECT FROM public.appointment WHERE id=p.appointment_id AND status='pending')
      AND vista_private.confirm_verified_scheduling_hold(p.organization_id,p.appointment_id,trace);
    IF NOT applied THEN reason := 'reservation_ineligible'; END IF;
  END IF;
  IF applied THEN
    UPDATE public.pay_intent SET application='scheduled',state='received',qr=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id;
  ELSE
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,reason,trace);
    IF p.application<>'scheduled' THEN
      UPDATE public.pay_intent SET application='review',state='review',qr=NULL,version=version+1,updated_at=clock_timestamp()
        WHERE id=p.id;
    END IF;
  END IF;
  PERFORM vista_private.pay_audit(p.organization_id,p.id,'receipt_recorded',trace);
END $$;


ALTER FUNCTION vista_private.pay_finish(uuid,uuid,jsonb) RENAME TO pay_finish_job;
REVOKE ALL ON FUNCTION vista_private.pay_finish_job(uuid,uuid,jsonb) FROM PUBLIC, vista_pay;

CREATE FUNCTION vista_private.pay_finish(job uuid, lease_token uuid, result jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE e public.pay_inbox%ROWTYPE; c public.pay_connection%ROWTYPE; p public.pay_intent%ROWTYPE;
  charge jsonb := result->'charge';
BEGIN
  IF NOT vista_private.pay_finish_job(job,lease_token,result) THEN RETURN false; END IF;
  IF result->>'kind' <> 'observation' OR charge->>'status'<>'received' OR charge->>'method'<>'PIX'
    OR nullif(charge->>'receiptRef','') IS NULL THEN RETURN true; END IF;
  SELECT i.* INTO e FROM public.pay_inbox i JOIN public.pay_job j ON j.inbox_id=i.id WHERE j.id=job;
  IF NOT FOUND OR e.charge_ref IS DISTINCT FROM charge->>'id' THEN RETURN true; END IF;
  SELECT * INTO c FROM public.pay_connection WHERE id=e.connection_id;
  IF c.account_ref IS DISTINCT FROM result->>'account' THEN RETURN true; END IF;
  -- The job processor already holds the agenda and intent locks for this reference.
  SELECT * INTO p FROM public.pay_intent WHERE connection_id=c.id AND organization_id=c.organization_id
    AND external_reference=charge->>'externalReference' AND provider_charge IS NULL
    AND currency=charge->>'currency' AND account_ref=c.account_ref;
  IF FOUND THEN
    -- Verified money in reconciliation does not select or confirm a primary charge.
    PERFORM vista_private.pay_record_receipt(p,c,charge,job);
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION vista_private.pay_finish(uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_finish(uuid,uuid,jsonb) TO vista_pay;

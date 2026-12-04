CREATE OR REPLACE FUNCTION vista_private.pay_read(target uuid, cursor_at timestamptz, cursor_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'finance.read') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'intents',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at DESC,i.id DESC) FROM (
      SELECT p.id,p.appointment_id,p.state,p.application,p.expected_cents,p.total_cents,p.provider,p.environment,p.provider_charge,
        p.created_at,p.hold_deadline,p.version,
        coalesce((SELECT sum(l.amount_cents) FROM public.pay_ledger l WHERE l.intent_id=p.id AND kind='receipt'),0) AS received_cents,
        coalesce((SELECT sum(l.amount_cents) FROM public.pay_ledger l WHERE l.intent_id=p.id AND kind='refund'),0) AS refunded_cents,
        (SELECT sum(l.net_cents) FROM public.pay_ledger l WHERE l.intent_id=p.id AND kind='receipt') AS net_cents,
        (SELECT sum(l.fee_cents) FROM public.pay_ledger l WHERE l.intent_id=p.id AND kind='receipt') AS fee_cents,
        coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount_cents ELSE -l.amount_cents END)
          FROM public.pay_ledger l WHERE l.intent_id=p.id
            AND (p.application<>'scheduled' OR l.charge_ref IS DISTINCT FROM p.provider_charge)),0) AS reconciliation_credit_cents,
        CASE WHEN p.total_cents IS NULL THEN NULL WHEN p.application='scheduled' THEN greatest(0,p.total_cents -
          coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount_cents ELSE -l.amount_cents END)
            FROM public.pay_ledger l WHERE l.intent_id=p.id AND l.charge_ref=p.provider_charge),0)) ELSE p.total_cents END AS procedure_balance_cents
      FROM public.pay_intent p WHERE organization_id=target
        AND (cursor_at IS NULL OR (p.created_at,p.id)<(cursor_at,cursor_id))
      ORDER BY p.created_at DESC,p.id DESC LIMIT 50
    ) i),'[]'),
    'reviews',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.last_at DESC,r.id DESC) FROM (
      SELECT id,intent_id,charge_ref,reason,first_at,last_at,occurrences FROM public.pay_review
      WHERE organization_id=target ORDER BY last_at DESC,id DESC LIMIT 50
    ) r),'[]'));
END $$;

CREATE OR REPLACE FUNCTION vista_private.pay_claim() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  j public.pay_job%ROWTYPE; p public.pay_intent%ROWTYPE; e public.pay_inbox%ROWTYPE;
  r public.pay_refund%ROWTYPE; c public.pay_connection%ROWTYPE; live_hold boolean := false; operation text;
BEGIN
  SELECT * INTO j FROM public.pay_job WHERE completed_at IS NULL AND available_at<=clock_timestamp()
    AND (lease_until IS NULL OR lease_until<=clock_timestamp())
    ORDER BY available_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.pay_job SET lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '60 seconds',
    attempts=attempts+1 WHERE id=j.id RETURNING * INTO j;
  IF j.inbox_id IS NOT NULL THEN
    SELECT * INTO e FROM public.pay_inbox WHERE id=j.inbox_id;
    SELECT * INTO c FROM public.pay_connection WHERE id=e.connection_id;
    SELECT * INTO p FROM public.pay_intent WHERE connection_id=c.id AND provider_charge=e.charge_ref;
    operation := 'event';
  ELSE
    IF j.refund_id IS NOT NULL THEN SELECT * INTO r FROM public.pay_refund WHERE id=j.refund_id; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=coalesce(j.intent_id,r.intent_id) FOR UPDATE;
    SELECT * INTO c FROM public.pay_connection WHERE id=p.connection_id;
    SELECT EXISTS(SELECT FROM public.appointment a WHERE a.id=p.appointment_id AND a.organization_id=p.organization_id
      AND a.status='pending' AND a.hold_expires_at>clock_timestamp() AND vista_private.has_active_vista_saude(a.organization_id))
      INTO live_hold;
    IF j.refund_id IS NOT NULL THEN
      operation := CASE WHEN r.state='requested' THEN 'refund_submit' ELSE 'refund_lookup' END;
      IF r.state IN ('failed','done') THEN operation := 'skip';
      ELSIF r.state='requested' THEN UPDATE public.pay_refund SET state='issuing' WHERE id=r.id; END IF;
    ELSIF p.state='requested' THEN
      IF live_hold AND c.enabled THEN
        operation := 'issue';
        UPDATE public.pay_intent SET state='issuing',attempts=attempts+1,version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
      ELSE
        UPDATE public.pay_intent SET state=CASE WHEN live_hold THEN 'failed' WHEN EXISTS (SELECT FROM public.appointment WHERE id=p.appointment_id AND status='cancelled') THEN 'cancelled' ELSE 'expired' END,
          version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
        PERFORM vista_private.pay_audit(p.organization_id,p.id,CASE WHEN live_hold THEN 'connection_disabled' ELSE 'intent_expired' END,j.id);
        operation := 'skip';
      END IF;
    ELSIF p.provider_charge IS NULL THEN
      operation := 'lookup';
    ELSE
      operation := 'inspect';
    END IF;
  END IF;
  RETURN jsonb_build_object('id',j.id,'lease',j.lease,'attempts',j.attempts,'operation',operation,'liveHold',live_hold,
    'connection', CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'provider',c.provider,'environment',c.environment,
      'account',c.account_ref,'credentialRef',c.credential_ref,'customerRef',c.sandbox_customer_ref) END,
    'intent',CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('id',p.id,'state',p.state,'externalReference',p.external_reference,
      'providerCharge',p.provider_charge,'amountCents',p.expected_cents,'holdDeadline',p.hold_deadline,
      'account',p.account_ref,'hasQr',p.qr IS NOT NULL) END,
    'event',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('charge',e.charge_ref,'type',e.event_type) END,
    'refund',CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'amountCents',r.amount_cents) END);
END $$;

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
  IF charge_id IS DISTINCT FROM p.provider_charge THEN reason := 'duplicate_charge';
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

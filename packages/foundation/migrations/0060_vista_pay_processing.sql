CREATE FUNCTION vista_private.pay_claim() RETURNS jsonb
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
        UPDATE public.pay_intent SET state=CASE WHEN live_hold THEN 'failed' ELSE 'expired' END,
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

CREATE FUNCTION vista_private.pay_defer(job uuid, outcome text, seconds integer, done boolean) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, public AS $$
  UPDATE public.pay_job SET lease=NULL,lease_until=NULL,
    available_at=clock_timestamp()+make_interval(secs=>greatest(1,least(seconds,86400))),
    completed_at=CASE WHEN done THEN clock_timestamp() END,
    last_error=outcome
  WHERE id=job
$$;

CREATE FUNCTION vista_private.pay_record_receipt(p public.pay_intent, c public.pay_connection, charge jsonb, trace uuid)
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
    applied := vista_private.confirm_verified_scheduling_hold(p.organization_id,p.appointment_id,trace);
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

CREATE FUNCTION vista_private.pay_record_refund(p public.pay_intent, c public.pay_connection, charge_id text,
  movement jsonb, trace uuid) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE ref public.pay_refund%ROWTYPE; cents integer := (movement->>'amountCents')::integer;
  reference text := movement->>'reference'; balance bigint; remaining bigint; inserted uuid; linked boolean;
BEGIN
  SELECT * INTO ref FROM public.pay_refund WHERE intent_id=p.id AND 'vista-pay-' || id = movement->>'marker' FOR UPDATE;
  linked := FOUND;
  IF linked AND (ref.amount_cents<>cents OR p.provider_charge IS DISTINCT FROM charge_id) THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'refund_mismatch',trace);
    RETURN;
  END IF;
  IF movement->>'status' <> 'done' THEN
    IF linked AND ref.state NOT IN ('done','failed') THEN
      UPDATE public.pay_refund SET state=CASE WHEN movement->>'status'='failed' THEN 'failed' ELSE 'pending' END WHERE id=ref.id;
      IF movement->>'status'='failed' THEN PERFORM vista_private.pay_review_record(c,p.id,charge_id,'refund_failed',trace); END IF;
    END IF;
    RETURN;
  END IF;
  IF reference IS NULL OR reference='' THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'refund_reference_missing',trace);
    RETURN;
  END IF;
  IF EXISTS(SELECT FROM public.pay_ledger WHERE intent_id=p.id AND kind='refund' AND charge_ref=charge_id AND movement_ref=reference) THEN RETURN; END IF;
  SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount_cents ELSE -amount_cents END),0)
    INTO balance FROM public.pay_ledger WHERE intent_id=p.id AND charge_ref=charge_id;
  IF cents>balance OR cents<=0 THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'refund_exceeds_verified_balance',trace);
    RETURN;
  END IF;
  INSERT INTO public.pay_ledger(organization_id,intent_id,charge_ref,movement_ref,kind,amount_cents)
    VALUES (p.organization_id,p.id,charge_id,reference,'refund',cents) ON CONFLICT DO NOTHING RETURNING id INTO inserted;
  IF inserted IS NULL THEN RETURN; END IF;
  IF linked THEN UPDATE public.pay_refund SET state='done' WHERE id=ref.id;
  ELSE PERFORM vista_private.pay_review_record(c,p.id,charge_id,'external_refund',trace); END IF;
  IF charge_id=p.provider_charge THEN
    remaining := balance-cents;
    UPDATE public.pay_intent SET state=CASE WHEN remaining=0 THEN 'refunded' WHEN application='review' THEN 'review' ELSE 'received' END,
      version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
  END IF;
  PERFORM vista_private.pay_audit(p.organization_id,p.id,'refund_recorded',trace);
END $$;

CREATE FUNCTION vista_private.pay_finish(job uuid, lease_token uuid, result jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  j public.pay_job%ROWTYPE; p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; a public.appointment%ROWTYPE;
  e public.pay_inbox%ROWTYPE; r public.pay_refund%ROWTYPE; charge jsonb := result->'charge'; movement jsonb;
  kind text := result->>'kind'; code text; charge_id text := charge->>'id'; wait_seconds integer;
  valid_hold boolean; financial boolean; qr_data jsonb := nullif(result->'qr','null'::jsonb);
BEGIN
  SELECT * INTO j FROM public.pay_job WHERE id=job AND lease=lease_token AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  wait_seconds := least(3600, 15 * (2 ^ least(j.attempts,8))::integer);
  IF kind='skip' THEN PERFORM vista_private.pay_defer(j.id,NULL,1,true); RETURN true; END IF;
  IF j.inbox_id IS NOT NULL THEN
    SELECT * INTO e FROM public.pay_inbox WHERE id=j.inbox_id;
    SELECT * INTO c FROM public.pay_connection WHERE id=e.connection_id;
    SELECT * INTO p FROM public.pay_intent WHERE connection_id=c.id AND
      (provider_charge=e.charge_ref OR external_reference=charge->>'externalReference')
      ORDER BY (provider_charge=e.charge_ref) DESC NULLS LAST LIMIT 1;
  ELSE
    IF j.refund_id IS NOT NULL THEN SELECT * INTO r FROM public.pay_refund WHERE id=j.refund_id; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=coalesce(j.intent_id,r.intent_id);
    SELECT * INTO c FROM public.pay_connection WHERE id=p.connection_id;
  END IF;
  IF p.id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || p.organization_id,0));
    SELECT * INTO a FROM public.appointment WHERE organization_id=p.organization_id AND id=p.appointment_id FOR UPDATE;
    SELECT * INTO p FROM public.pay_intent WHERE id=p.id FOR UPDATE;
    valid_hold := a.status='pending' AND a.hold_expires_at>clock_timestamp() AND vista_private.has_active_vista_saude(p.organization_id);
  END IF;
  IF j.inbox_id IS NOT NULL AND kind NOT IN ('observation','missing') THEN
    PERFORM vista_private.pay_review_record(c,p.id,e.charge_ref,kind,j.id);
    PERFORM vista_private.pay_defer(j.id,kind,wait_seconds,false);
    RETURN true;
  END IF;
  IF j.inbox_id IS NOT NULL THEN
    UPDATE public.pay_inbox SET processed_at=clock_timestamp() WHERE id=e.id;
    IF p.id IS NULL OR p.provider_charge IS NULL THEN
      PERFORM vista_private.pay_review_record(c,p.id,e.charge_ref,CASE WHEN p.id IS NULL THEN 'unknown_charge' ELSE 'unbound_charge_event' END,j.id);
      PERFORM vista_private.pay_defer(j.id,NULL,1,true);
      RETURN true;
    END IF;
  END IF;

  IF kind IN ('submission_unknown','lookup_empty','duplicate_reference','configuration','account_mismatch','provider_error','missing','rejected','refund_pending') THEN
    IF r.id IS NOT NULL THEN
      UPDATE public.pay_refund SET state=CASE WHEN kind='rejected' THEN 'failed'
        WHEN kind='refund_pending' THEN 'pending' ELSE 'submission_unknown' END
        WHERE id=r.id AND state NOT IN ('done','failed');
      IF kind='rejected' THEN
        UPDATE public.pay_intent SET state=CASE WHEN p.application='review' THEN 'review' ELSE 'received' END,
          version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state='refund_pending';
      END IF;
    ELSIF p.provider_charge IS NULL THEN
      UPDATE public.pay_intent SET state=CASE WHEN kind='rejected' THEN 'failed'
        WHEN kind='duplicate_reference' THEN 'review' ELSE 'submission_unknown' END,version=version+1,updated_at=clock_timestamp()
        WHERE id=p.id AND state IN ('issuing','submission_unknown','review');
    ELSIF NOT valid_hold THEN
      UPDATE public.pay_intent SET qr=NULL, state=CASE WHEN a.status='cancelled' THEN 'cancelled' ELSE 'expired' END,
        version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state IN ('payable','issuing','submission_unknown');
    END IF;
    IF kind <> 'refund_pending' THEN PERFORM vista_private.pay_review_record(c,p.id,coalesce(e.charge_ref,p.provider_charge),kind,j.id); END IF;
    PERFORM vista_private.pay_defer(j.id,kind,wait_seconds,j.inbox_id IS NOT NULL OR kind='rejected');
    RETURN true;
  END IF;

  code := CASE WHEN result->>'account' IS DISTINCT FROM p.account_ref OR c.account_ref IS DISTINCT FROM p.account_ref
    THEN 'account_mismatch' WHEN charge->>'externalReference' IS DISTINCT FROM p.external_reference THEN 'reference_mismatch'
    WHEN j.inbox_id IS NOT NULL AND charge_id IS DISTINCT FROM e.charge_ref THEN 'charge_mismatch'
    WHEN j.inbox_id IS NULL AND p.provider_charge IS NOT NULL AND charge_id IS DISTINCT FROM p.provider_charge THEN 'charge_mismatch'
    WHEN charge->>'currency' IS DISTINCT FROM p.currency THEN 'currency_mismatch'
    WHEN charge->>'method' IS DISTINCT FROM 'PIX' THEN 'method_mismatch'
    WHEN kind='bind' AND (charge->>'amountCents')::integer IS DISTINCT FROM p.expected_cents THEN 'amount_mismatch' END;
  IF code IS NOT NULL THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,code,j.id);
    UPDATE public.pay_intent SET state='review',application='review',qr=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id AND application<>'scheduled' AND state NOT IN ('received','refund_pending','refunded');
    PERFORM vista_private.pay_defer(j.id,code,wait_seconds,j.inbox_id IS NOT NULL);
    RETURN true;
  END IF;

  IF kind='bind' THEN
    IF p.provider_charge IS NULL THEN
      IF EXISTS(SELECT FROM public.pay_intent i WHERE i.connection_id=c.id AND i.provider_charge=charge_id AND i.id<>p.id) THEN
        PERFORM vista_private.pay_review_record(c,p.id,charge_id,'charge_already_bound',j.id);
        PERFORM vista_private.pay_defer(j.id,'charge_already_bound',3600,false);
        RETURN true;
      END IF;
      UPDATE public.pay_intent SET provider_charge=charge_id,version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
      PERFORM vista_private.pay_audit(p.organization_id,p.id,'charge_bound',j.id);
    END IF;
    PERFORM vista_private.pay_defer(j.id,NULL,1,false);
    RETURN true;
  END IF;

  financial := charge->>'status'='received' AND nullif(charge->>'receiptRef','') IS NOT NULL;
  IF financial THEN
    PERFORM vista_private.pay_record_receipt(p,c,charge,j.id);
  ELSIF charge->>'status'='received' THEN
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'missing_pix_evidence',j.id);
    UPDATE public.pay_intent SET state='review',application='review',qr=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id AND application='unapplied' AND state NOT IN ('refund_pending','refunded');
  ELSIF charge_id=p.provider_charge AND r.id IS NULL AND p.state IN ('issuing','payable','submission_unknown','expired','cancelled') THEN
    IF (charge->>'amountCents')::integer IS DISTINCT FROM p.expected_cents THEN
      PERFORM vista_private.pay_review_record(c,p.id,charge_id,'amount_mismatch',j.id);
      UPDATE public.pay_intent SET state='review',application='review',qr=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
    ELSIF valid_hold AND charge->>'status'='payable' THEN
      UPDATE public.pay_intent SET state='payable',qr=coalesce(qr_data,qr),version=version+1,updated_at=clock_timestamp()
        WHERE id=p.id AND (state<>'payable' OR qr_data IS NOT NULL);
    ELSIF NOT valid_hold OR charge->>'status' IN ('cancelled','expired') THEN
      UPDATE public.pay_intent SET qr=NULL,state=CASE WHEN a.status='cancelled' OR charge->>'status'='cancelled' THEN 'cancelled' ELSE 'expired' END,
        version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state NOT IN ('cancelled','expired');
    END IF;
  END IF;

  FOR movement IN SELECT value FROM jsonb_array_elements(coalesce(result->'refunds','[]')) LOOP
    PERFORM vista_private.pay_record_refund(p,c,charge_id,movement,j.id);
  END LOOP;
  IF r.id IS NOT NULL AND NOT EXISTS(SELECT FROM public.pay_refund WHERE id=r.id AND state IN ('done','failed'))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(coalesce(result->'refunds','[]')) m WHERE m->>'marker'='vista-pay-' || r.id) THEN
    UPDATE public.pay_refund SET state='submission_unknown' WHERE id=r.id;
    PERFORM vista_private.pay_review_record(c,p.id,charge_id,'refund_not_located',j.id);
  END IF;
  IF r.id IS NOT NULL AND EXISTS(SELECT FROM public.pay_refund WHERE id=r.id AND state='failed') THEN
    UPDATE public.pay_intent SET state=CASE WHEN application='review' THEN 'review' ELSE 'received' END,
      version=version+1,updated_at=clock_timestamp() WHERE id=p.id AND state='refund_pending';
  END IF;
  PERFORM vista_private.pay_defer(j.id,NULL, CASE WHEN valid_hold THEN 45 WHEN r.id IS NOT NULL THEN wait_seconds ELSE 21600 END,
    j.inbox_id IS NOT NULL OR (r.id IS NOT NULL AND EXISTS(SELECT FROM public.pay_refund WHERE id=r.id AND state IN ('done','failed'))));
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.pay_claim(), vista_private.pay_finish(uuid,uuid,jsonb),
  vista_private.pay_defer(uuid,text,integer,boolean), vista_private.pay_record_receipt(public.pay_intent,public.pay_connection,jsonb,uuid),
  vista_private.pay_record_refund(public.pay_intent,public.pay_connection,text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_claim(), vista_private.pay_finish(uuid,uuid,jsonb) TO vista_pay;

ALTER TABLE public.pay_connection DROP CONSTRAINT pay_connection_check;
ALTER TABLE public.pay_connection ADD CONSTRAINT pay_connection_provider_environment
  CHECK ((provider,environment) IN (('simulated','local'),('asaas','sandbox'),
    ('infinitepay','local'),('infinitepay','production'),('manual_pix','local')));
ALTER TABLE public.pay_connection ADD COLUMN allow_checkout_card boolean NOT NULL DEFAULT false;

CREATE TABLE public.pay_checkout (
  intent_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  url text CHECK (url LIKE 'https://checkout.infinitepay.com.br/%' AND length(url)<=2048),
  lease uuid,
  lease_until timestamptz,
  completed_at timestamptz,
  CHECK ((lease IS NULL)=(lease_until IS NULL)),
  FOREIGN KEY (organization_id,intent_id) REFERENCES public.pay_intent(organization_id,id)
);

CREATE TABLE public.pay_checkout_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  invoice_slug text NOT NULL CHECK (invoice_slug ~ '^[A-Za-z0-9_.:-]{1,140}$'),
  transaction_nsu text NOT NULL CHECK (transaction_nsu ~ '^[A-Za-z0-9_.:-]{1,140}$'),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0,
  lease uuid,
  lease_until timestamptz,
  completed_at timestamptz,
  capture_method text CHECK (capture_method IN ('pix','credit_card')),
  original_cents integer CHECK (original_cents>0),
  charged_cents integer CHECK (charged_cents>0),
  installments integer CHECK (installments BETWEEN 1 AND 12),
  UNIQUE (intent_id,invoice_slug,transaction_nsu),
  FOREIGN KEY (organization_id,intent_id) REFERENCES public.pay_intent(organization_id,id),
  CHECK ((lease IS NULL)=(lease_until IS NULL))
);
CREATE INDEX pay_checkout_issue_due ON public.pay_checkout(intent_id) WHERE completed_at IS NULL;
CREATE INDEX pay_checkout_event_due ON public.pay_checkout_inbox(available_at,id) WHERE completed_at IS NULL;

DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['pay_checkout','pay_checkout_inbox'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',item);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',item);
    EXECUTE format('CREATE POLICY maintenance ON public.%I TO vista_migrate USING (true) WITH CHECK (true)',item);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',item);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION vista_private.pay_public_intent(token_digest text, session_digest text, create_new boolean, trace uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE a public.appointment%ROWTYPE; p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; new_id uuid;
BEGIN
  SELECT ap.* INTO a FROM public.appointment ap
    JOIN public.scheduling_session s ON s.session_hash=ap.hold_session_hash AND s.channel=ap.booking_origin
    WHERE ap.manage_hash=token_digest AND ap.manage_expires_at>clock_timestamp() AND ap.pending_reason='payment_hold'
      AND s.session_hash=session_digest AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() FOR SHARE OF s;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || a.organization_id,0));
  SELECT * INTO a FROM public.appointment ap WHERE ap.id=a.id AND ap.manage_hash=token_digest
    AND ap.manage_expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND OR NOT vista_private.has_active_vista_saude(a.organization_id) THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.pay_intent WHERE organization_id=a.organization_id AND appointment_id=a.id;
  IF NOT FOUND THEN
    IF NOT create_new OR a.status<>'pending' OR NOT vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp()) THEN RETURN NULL; END IF;
    SELECT * INTO c FROM public.pay_connection WHERE organization_id=a.organization_id AND enabled FOR SHARE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    new_id := gen_random_uuid();
    INSERT INTO public.pay_intent(id,organization_id,appointment_id,connection_id,provider,environment,account_ref,
      expected_cents,total_cents,external_reference,hold_deadline)
      VALUES (new_id,a.organization_id,a.id,c.id,c.provider,c.environment,c.account_ref,
        a.booking_deposit_cents,a.booking_price_cents,'vista-pay-' || new_id,a.hold_expires_at) RETURNING * INTO p;
    IF c.provider='infinitepay' THEN
      INSERT INTO public.pay_checkout(organization_id,intent_id) VALUES (a.organization_id,p.id);
    ELSIF c.provider='manual_pix' THEN
      UPDATE public.pay_intent SET state='payable' WHERE id=p.id RETURNING * INTO p;
    ELSE
      INSERT INTO public.pay_job(organization_id,intent_id) VALUES (a.organization_id,p.id);
    END IF;
    PERFORM vista_private.pay_audit(a.organization_id,p.id,'intent_requested',trace);
  END IF;
  RETURN jsonb_build_object('id',p.id,'state',p.state,'application',p.application,'amountCents',p.expected_cents,
    'currency',p.currency,'environment',p.environment,'holdDeadline',p.hold_deadline,
    'reservationState', CASE WHEN a.status='pending' AND a.hold_expires_at<=clock_timestamp() THEN 'expired' ELSE a.status::text END,
    'provider', p.provider,
    'checkout', CASE WHEN p.provider='infinitepay' AND p.state='payable' AND a.status='pending'
      AND vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp())
      AND EXISTS(SELECT FROM public.pay_connection WHERE id=p.connection_id AND enabled)
      THEN (SELECT jsonb_build_object('url',q.url,'expiresAt',p.hold_deadline) FROM public.pay_checkout q
        WHERE q.intent_id=p.id AND q.url IS NOT NULL) END,
    'pix',CASE WHEN p.state='payable' AND a.status='pending' AND a.hold_expires_at>clock_timestamp()
      AND EXISTS(SELECT FROM public.pay_connection WHERE id=p.connection_id AND enabled)
      AND (p.qr->>'expiresAt')::timestamptz>clock_timestamp() THEN p.qr END);
END $$;

CREATE FUNCTION vista_private.pay_checkout_accept(connection uuid, digest text, order_ref text, invoice text, txn text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE;
BEGIN
  IF invoice !~ '^[A-Za-z0-9_.:-]{1,140}$' OR txn !~ '^[A-Za-z0-9_.:-]{1,140}$' THEN RETURN false; END IF;
  SELECT i.* INTO p FROM public.pay_intent i JOIN public.pay_connection c
    ON c.id=i.connection_id AND c.organization_id=i.organization_id
    WHERE c.id=connection AND c.webhook_digest=digest AND c.provider='infinitepay'
      AND i.provider='infinitepay' AND i.external_reference=order_ref FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Bound the unsigned hints per known order. Evidence and mutations stay with the worker.
  IF (SELECT count(*) FROM public.pay_checkout_inbox e WHERE e.intent_id=p.id)>=30 THEN RETURN true; END IF;
  INSERT INTO public.pay_checkout_inbox(organization_id,intent_id,invoice_slug,transaction_nsu)
    VALUES (p.organization_id,p.id,invoice,txn) ON CONFLICT DO NOTHING;
  RETURN true;
END $$;

CREATE FUNCTION vista_private.pay_checkout_claim(include_production boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; q public.pay_checkout%ROWTYPE;
  e public.pay_checkout_inbox%ROWTYPE; lease_id uuid := gen_random_uuid(); op text; work_id uuid;
BEGIN
  SELECT i.* INTO e FROM public.pay_checkout_inbox i JOIN public.pay_intent j ON j.id=i.intent_id
    WHERE i.completed_at IS NULL AND i.available_at<=clock_timestamp()
      AND (i.lease_until IS NULL OR i.lease_until<=clock_timestamp()) AND (j.environment='local' OR include_production)
    ORDER BY i.available_at,i.id LIMIT 1 FOR UPDATE OF i SKIP LOCKED;
  IF FOUND THEN
    UPDATE public.pay_checkout_inbox SET attempts=attempts+1,lease=lease_id,lease_until=clock_timestamp()+interval '60 seconds' WHERE id=e.id;
    SELECT * INTO p FROM public.pay_intent WHERE id=e.intent_id;
    work_id:=e.id; op:='verify';
  ELSE
    SELECT i.* INTO q FROM public.pay_checkout i JOIN public.pay_intent j ON j.id=i.intent_id
      WHERE i.completed_at IS NULL AND (i.lease_until IS NULL OR i.lease_until<=clock_timestamp())
        AND (j.environment='local' OR include_production)
      ORDER BY j.created_at,i.intent_id LIMIT 1 FOR UPDATE OF i SKIP LOCKED;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=q.intent_id FOR UPDATE;
    work_id:=p.id;
    op:=CASE WHEN p.state='issuing' THEN 'unknown'
      WHEN p.state='requested' AND EXISTS (SELECT FROM public.appointment a JOIN public.pay_connection c ON c.id=p.connection_id
        WHERE a.id=p.appointment_id AND a.organization_id=p.organization_id AND a.status='pending' AND c.enabled
          AND c.account_ref=p.account_ref AND vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp())
          AND vista_private.has_active_vista_saude(a.organization_id)) THEN 'issue'
      ELSE 'skip' END;
    UPDATE public.pay_checkout SET lease=lease_id,lease_until=clock_timestamp()+interval '60 seconds' WHERE intent_id=p.id;
    IF op='issue' THEN
      UPDATE public.pay_intent SET state='issuing',attempts=attempts+1,version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
    END IF;
  END IF;
  SELECT * INTO c FROM public.pay_connection WHERE id=p.connection_id AND organization_id=p.organization_id;
  RETURN jsonb_build_object('id',work_id,'lease',lease_id,'operation',op,'connection',c.id,
    'environment',p.environment,'account',p.account_ref,'accountCurrent',c.account_ref,
    'credentialRef',c.credential_ref,'externalReference',p.external_reference,'amountCents',p.expected_cents,
    'holdDeadline',p.hold_deadline,'invoice',e.invoice_slug,'transaction',e.transaction_nsu);
END $$;

CREATE FUNCTION vista_private.pay_checkout_finish(work_id uuid, lease_id uuid, verification boolean, outcome jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; e public.pay_checkout_inbox%ROWTYPE;
  q public.pay_checkout%ROWTYPE; why text := outcome->>'kind'; next_state text;
  amount integer; charged integer; parts integer; method text; receipt text;
BEGIN
  IF verification THEN
    SELECT * INTO e FROM public.pay_checkout_inbox WHERE id=work_id AND lease=lease_id AND completed_at IS NULL
      AND lease_until>clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=e.intent_id;
  ELSE
    SELECT * INTO q FROM public.pay_checkout WHERE intent_id=work_id AND lease=lease_id AND completed_at IS NULL
      AND lease_until>clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=q.intent_id;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || p.organization_id,0));
  SELECT * INTO p FROM public.pay_intent WHERE id=p.id FOR UPDATE;
  SELECT * INTO c FROM public.pay_connection WHERE id=p.connection_id AND organization_id=p.organization_id FOR SHARE;

  IF NOT verification THEN
    IF why='linked' AND p.account_ref=c.account_ref THEN
      UPDATE public.pay_checkout SET url=outcome->>'url' WHERE intent_id=p.id;
      next_state:='payable';
    ELSIF why='unknown' OR why='linked' THEN
      next_state:='submission_unknown';
      PERFORM vista_private.pay_review_record(c,p.id,NULL,'checkout_submission_unknown',work_id);
    ELSIF why='skip' THEN
      next_state:=CASE WHEN p.hold_deadline<=clock_timestamp() THEN 'expired'
        WHEN EXISTS (SELECT FROM public.appointment WHERE id=p.appointment_id AND status='cancelled') THEN 'cancelled'
        ELSE 'failed' END;
    ELSE next_state:='failed';
    END IF;
    UPDATE public.pay_intent SET state=next_state,version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id AND state IN ('requested','issuing');
    UPDATE public.pay_checkout SET completed_at=clock_timestamp(),lease=NULL,lease_until=NULL WHERE intent_id=p.id;
    PERFORM vista_private.pay_audit(p.organization_id,p.id,'checkout_' || next_state,work_id);
    RETURN true;
  END IF;

  IF (why IN ('unconfirmed','transport') AND e.attempts<5) THEN
    UPDATE public.pay_checkout_inbox SET available_at=clock_timestamp()+make_interval(secs=>15*power(2,e.attempts)),
      lease=NULL,lease_until=NULL WHERE id=e.id;
    RETURN true;
  END IF;
  UPDATE public.pay_checkout_inbox SET completed_at=clock_timestamp(),lease=NULL,lease_until=NULL WHERE id=e.id;
  IF why<>'verified' OR p.account_ref<>c.account_ref THEN
    IF why NOT IN ('unconfirmed','verified') OR p.account_ref<>c.account_ref THEN
      PERFORM vista_private.pay_review_record(c,p.id,NULL,'checkout_verification_unavailable',work_id);
    END IF;
    RETURN true;
  END IF;

  amount:=(outcome->>'amount')::integer;
  charged:=(outcome->>'paid_amount')::integer;
  parts:=(outcome->>'installments')::integer;
  method:=outcome->>'capture_method';
  receipt:=e.transaction_nsu;
  UPDATE public.pay_checkout_inbox SET capture_method=method,original_cents=amount,charged_cents=charged,
    installments=parts WHERE id=e.id;
  IF EXISTS (SELECT FROM public.pay_ledger l JOIN public.pay_intent i ON i.id=l.intent_id
    WHERE i.connection_id=c.id AND l.kind='receipt' AND l.movement_ref=receipt AND i.id<>p.id) THEN
    PERFORM vista_private.pay_review_record(c,p.id,receipt,'checkout_transaction_conflict',work_id);
    RETURN true;
  END IF;

  IF amount<>p.expected_cents OR charged<amount OR (method='pix' AND parts<>1)
    OR (method='credit_card' AND NOT c.allow_checkout_card) THEN
    INSERT INTO public.pay_ledger(organization_id,intent_id,charge_ref,movement_ref,kind,amount_cents)
      VALUES (p.organization_id,p.id,receipt,receipt,'receipt',amount) ON CONFLICT DO NOTHING;
    PERFORM vista_private.pay_review_record(c,p.id,receipt,'checkout_value_or_method_mismatch',work_id);
    UPDATE public.pay_intent SET state='review',application='review',version=version+1,updated_at=clock_timestamp()
      WHERE id=p.id AND application<>'scheduled';
    RETURN true;
  END IF;
  IF p.provider_charge IS NULL THEN
    UPDATE public.pay_intent SET provider_charge=receipt WHERE id=p.id RETURNING * INTO p;
  END IF;
  -- The independent check does not provide a paidAt timestamp. The agenda's server clock still gates confirmation.
  PERFORM vista_private.pay_record_receipt(p,c,jsonb_build_object('amountCents',amount,'id',receipt,'receiptRef',receipt,
    'paidAt',CASE WHEN p.hold_deadline<=clock_timestamp() THEN clock_timestamp() END),work_id);
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.pay_checkout_accept(uuid,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION vista_private.pay_checkout_claim(boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION vista_private.pay_checkout_finish(uuid,uuid,boolean,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_checkout_accept(uuid,text,text,text,text) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.pay_checkout_claim(boolean),vista_private.pay_checkout_finish(uuid,uuid,boolean,jsonb) TO vista_pay;

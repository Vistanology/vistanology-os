GRANT USAGE ON SCHEMA vista_private TO vista_pay;

CREATE TABLE pay_connection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  provider text NOT NULL,
  environment text NOT NULL,
  account_ref text NOT NULL CHECK (length(account_ref) BETWEEN 1 AND 120),
  credential_ref text NOT NULL CHECK (credential_ref ~ '^[A-Za-z0-9_-]{1,80}$'),
  sandbox_customer_ref text,
  webhook_digest text NOT NULL CHECK (webhook_digest ~ '^[0-9a-f]{64}$'),
  enabled boolean NOT NULL DEFAULT false,
  UNIQUE (organization_id,id),
  UNIQUE (provider,environment,account_ref),
  CHECK ((provider,environment) IN (('simulated','local'),('asaas','sandbox'))),
  CHECK (provider <> 'asaas' OR (sandbox_customer_ref IS NOT NULL AND sandbox_customer_ref ~ '^cus_[A-Za-z0-9]+$'))
);
CREATE UNIQUE INDEX pay_connection_one_enabled ON pay_connection(organization_id) WHERE enabled;

CREATE TABLE pay_intent (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  appointment_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  provider text NOT NULL,
  environment text NOT NULL,
  account_ref text NOT NULL,
  expected_cents integer NOT NULL CHECK (expected_cents BETWEEN 1 AND 10000000),
  total_cents integer CHECK (total_cents >= expected_cents),
  currency text NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  external_reference text NOT NULL UNIQUE,
  provider_charge text,
  state text NOT NULL DEFAULT 'requested' CHECK (state IN ('requested','issuing','payable','received','submission_unknown',
    'expired','cancelled','failed','review','refund_pending','refunded')),
  application text NOT NULL DEFAULT 'unapplied' CHECK (application IN ('unapplied','scheduled','review')),
  hold_deadline timestamptz NOT NULL,
  qr jsonb,
  version integer NOT NULL DEFAULT 1,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id,id), UNIQUE (organization_id,appointment_id), UNIQUE (connection_id,provider_charge),
  FOREIGN KEY (organization_id,appointment_id) REFERENCES appointment(organization_id,id),
  FOREIGN KEY (organization_id,connection_id) REFERENCES pay_connection(organization_id,id)
);
CREATE INDEX pay_intent_tenant_recent ON pay_intent(organization_id,created_at DESC,id);

CREATE TABLE pay_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  event_ref text NOT NULL,
  event_type text NOT NULL,
  charge_ref text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  processed_at timestamptz,
  UNIQUE (organization_id,id), UNIQUE (connection_id,event_ref),
  FOREIGN KEY (organization_id,connection_id) REFERENCES pay_connection(organization_id,id)
);

CREATE TABLE pay_refund (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  request_key uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth_user(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  reason text NOT NULL CHECK (length(reason) BETWEEN 3 AND 240),
  state text NOT NULL DEFAULT 'requested' CHECK (state IN ('requested','issuing','pending','submission_unknown','failed','done')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id,id), UNIQUE (intent_id,request_key),
  FOREIGN KEY (organization_id,intent_id) REFERENCES pay_intent(organization_id,id)
);
CREATE UNIQUE INDEX pay_one_active_refund ON pay_refund(intent_id)
  WHERE state IN ('requested','issuing','pending','submission_unknown');

CREATE TABLE pay_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  charge_ref text NOT NULL,
  movement_ref text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('receipt','refund')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  net_cents integer CHECK (net_cents BETWEEN 0 AND amount_cents),
  fee_cents integer GENERATED ALWAYS AS (amount_cents - net_cents) STORED,
  provider_paid_at timestamptz,
  provider_paid_date date,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (intent_id,kind,charge_ref,movement_ref),
  FOREIGN KEY (organization_id,intent_id) REFERENCES pay_intent(organization_id,id)
);
CREATE UNIQUE INDEX pay_one_receipt_per_charge ON pay_ledger(intent_id,charge_ref) WHERE kind = 'receipt';
CREATE INDEX pay_ledger_tenant_recent ON pay_ledger(organization_id,recorded_at,id);

CREATE TABLE pay_review (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  intent_id uuid,
  charge_ref text NOT NULL DEFAULT '',
  reason text NOT NULL,
  first_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  occurrences integer NOT NULL DEFAULT 1,
  UNIQUE NULLS NOT DISTINCT (connection_id,intent_id,charge_ref,reason),
  FOREIGN KEY (organization_id,connection_id) REFERENCES pay_connection(organization_id,id),
  FOREIGN KEY (organization_id,intent_id) REFERENCES pay_intent(organization_id,id)
);

CREATE TABLE pay_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  intent_id uuid,
  inbox_id uuid,
  refund_id uuid,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0,
  lease uuid,
  lease_until timestamptz,
  completed_at timestamptz,
  last_error text,
  CHECK (num_nonnulls(intent_id,inbox_id,refund_id) = 1),
  CHECK ((lease IS NULL) = (lease_until IS NULL)),
  UNIQUE (intent_id), UNIQUE (inbox_id), UNIQUE (refund_id),
  FOREIGN KEY (organization_id,intent_id) REFERENCES pay_intent(organization_id,id),
  FOREIGN KEY (organization_id,inbox_id) REFERENCES pay_inbox(organization_id,id),
  FOREIGN KEY (organization_id,refund_id) REFERENCES pay_refund(organization_id,id)
);
CREATE INDEX pay_job_due ON pay_job(available_at,id) WHERE completed_at IS NULL;

DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['pay_connection','pay_intent','pay_inbox','pay_refund','pay_ledger','pay_review','pay_job'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format('CREATE POLICY maintenance ON public.%I TO vista_migrate USING (true) WITH CHECK (true)', tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', tab);
  END LOOP;
END $$;

CREATE FUNCTION vista_private.pay_audit(target uuid, subject uuid, action text, trace uuid, actor uuid DEFAULT NULL) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, public AS $$
  INSERT INTO public.audit_event (organization_id,actor_kind,actor_id,action,resource_id,correlation_id)
  VALUES (target, CASE WHEN actor IS NULL THEN 'system' ELSE 'account' END, actor, 'pay.' || action, subject, trace)
$$;

CREATE FUNCTION vista_private.pay_review_record(c public.pay_connection, intent uuid, charge text, why text, trace uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.pay_review(organization_id,connection_id,intent_id,charge_ref,reason)
    VALUES (c.organization_id,c.id,intent,coalesce(charge,''),why)
    ON CONFLICT (connection_id,intent_id,charge_ref,reason) DO UPDATE
    SET last_at=clock_timestamp(), occurrences=pay_review.occurrences+1;
  PERFORM vista_private.pay_audit(c.organization_id,coalesce(intent,c.id),'review.' || why,trace);
END $$;

CREATE FUNCTION vista_private.pay_public_intent(token_digest text, session_digest text, create_new boolean, trace uuid) RETURNS jsonb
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
    INSERT INTO public.pay_job(organization_id,intent_id) VALUES (a.organization_id,p.id);
    PERFORM vista_private.pay_audit(a.organization_id,p.id,'intent_requested',trace);
  END IF;
  RETURN jsonb_build_object('id',p.id,'state',p.state,'application',p.application,'amountCents',p.expected_cents,
    'currency',p.currency,'environment',p.environment,'holdDeadline',p.hold_deadline,
    'reservationState', CASE WHEN a.status='pending' AND a.hold_expires_at<=clock_timestamp() THEN 'expired' ELSE a.status::text END,
    'pix',CASE WHEN p.state='payable' AND a.status='pending' AND a.hold_expires_at>clock_timestamp()
      AND EXISTS(SELECT FROM public.pay_connection WHERE id=p.connection_id AND enabled)
      AND (p.qr->>'expiresAt')::timestamptz>clock_timestamp() THEN p.qr END);
END $$;

CREATE FUNCTION vista_private.pay_accept_event(connection uuid, digest text, event_ref text, event_type text, charge text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c public.pay_connection%ROWTYPE; inbox uuid;
BEGIN
  SELECT * INTO c FROM public.pay_connection WHERE id=connection AND webhook_digest=digest;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.pay_inbox(organization_id,connection_id,event_ref,event_type,charge_ref)
    VALUES (c.organization_id,c.id,event_ref,event_type,charge)
    ON CONFLICT (connection_id,event_ref) DO NOTHING RETURNING id INTO inbox;
  IF inbox IS NOT NULL THEN INSERT INTO public.pay_job(organization_id,inbox_id) VALUES (c.organization_id,inbox); END IF;
  RETURN true;
END $$;

CREATE FUNCTION vista_private.pay_read(target uuid, cursor_at timestamptz, cursor_id uuid) RETURNS jsonb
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
        CASE WHEN p.total_cents IS NULL THEN NULL WHEN p.application='scheduled' THEN greatest(0,p.total_cents -
          coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount_cents ELSE -l.amount_cents END)
            FROM public.pay_ledger l WHERE l.intent_id=p.id),0)) ELSE p.total_cents END AS procedure_balance_cents
      FROM public.pay_intent p WHERE organization_id=target
        AND (cursor_at IS NULL OR (p.created_at,p.id)<(cursor_at,cursor_id))
      ORDER BY p.created_at DESC,p.id DESC LIMIT 50
    ) i),'[]'),
    'reviews',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.last_at DESC,r.id DESC) FROM (
      SELECT id,intent_id,charge_ref,reason,first_at,last_at,occurrences FROM public.pay_review
      WHERE organization_id=target ORDER BY last_at DESC,id DESC LIMIT 50
    ) r),'[]'));
END $$;

CREATE FUNCTION vista_private.pay_request_refund(target uuid, intent uuid, key uuid, cents integer, motive text, trace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; ref public.pay_refund%ROWTYPE; refundable bigint;
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'finance.adjust') THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.pay_intent WHERE organization_id=target AND id=intent FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ref FROM public.pay_refund WHERE intent_id=intent AND request_key=key;
  IF FOUND THEN
    IF ref.amount_cents<>cents OR ref.reason<>motive THEN
      RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_refund_conflict',MESSAGE='Refund replay conflict';
    END IF;
  ELSE
    IF p.provider_charge IS NULL OR EXISTS(SELECT FROM public.pay_refund WHERE intent_id=intent
        AND state IN ('requested','issuing','pending','submission_unknown')) THEN
      RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_refund_conflict',MESSAGE='Refund unavailable';
    END IF;
    SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount_cents ELSE -amount_cents END),0)
      INTO refundable FROM public.pay_ledger WHERE intent_id=intent AND charge_ref=p.provider_charge;
    IF cents<=0 OR cents>refundable THEN
      RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_refund_conflict',MESSAGE='Refund exceeds balance';
    END IF;
    INSERT INTO public.pay_refund(organization_id,intent_id,request_key,actor_id,amount_cents,reason)
      VALUES (target,intent,key,vista_private.actor_id(),cents,motive) RETURNING * INTO ref;
    INSERT INTO public.pay_job(organization_id,refund_id) VALUES (target,ref.id);
    UPDATE public.pay_intent SET state='refund_pending',version=version+1,updated_at=clock_timestamp() WHERE id=p.id;
    PERFORM vista_private.pay_audit(target,ref.id,'refund_requested',trace,vista_private.actor_id());
  END IF;
  RETURN jsonb_build_object('id',ref.id,'state',ref.state,'amountCents',ref.amount_cents);
END $$;

REVOKE ALL ON FUNCTION vista_private.pay_audit(uuid,uuid,text,uuid,uuid),
  vista_private.pay_review_record(public.pay_connection,uuid,text,text,uuid),
  vista_private.pay_public_intent(text,text,boolean,uuid), vista_private.pay_accept_event(uuid,text,text,text,text),
  vista_private.pay_read(uuid,timestamptz,uuid), vista_private.pay_request_refund(uuid,uuid,uuid,integer,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_public_intent(text,text,boolean,uuid), vista_private.pay_accept_event(uuid,text,text,text,text),
  vista_private.pay_read(uuid,timestamptz,uuid), vista_private.pay_request_refund(uuid,uuid,uuid,integer,text,uuid) TO vista_app;

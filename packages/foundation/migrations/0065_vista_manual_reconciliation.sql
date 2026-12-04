ALTER TABLE public.pay_connection ADD COLUMN manual_pix_key text
  CHECK (manual_pix_key IS NULL OR (provider='manual_pix' AND length(manual_pix_key) BETWEEN 8 AND 140));

CREATE TABLE public.pay_manual_receipt (
  organization_id uuid NOT NULL,
  intent_id uuid PRIMARY KEY,
  connection_id uuid NOT NULL,
  transaction_ref text NOT NULL CHECK (transaction_ref ~ '^[A-Za-z0-9_.:-]{1,140}$'),
  actor_id uuid NOT NULL REFERENCES public.auth_user(id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(connection_id,transaction_ref),
  FOREIGN KEY (organization_id,intent_id) REFERENCES public.pay_intent(organization_id,id),
  FOREIGN KEY (organization_id,connection_id) REFERENCES public.pay_connection(organization_id,id)
);

CREATE TABLE public.pay_external_refund (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  charge_ref text NOT NULL,
  request_key uuid NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents>0),
  reason text NOT NULL CHECK (length(reason) BETWEEN 3 AND 240),
  state text NOT NULL CHECK (state IN ('requested','waiting_external','reported','verified','discrepancy')),
  external_ref text CHECK (external_ref ~ '^[A-Za-z0-9_.:-]{1,140}$'),
  requested_by uuid NOT NULL REFERENCES public.auth_user(id),
  reported_by uuid REFERENCES public.auth_user(id),
  verified_by uuid REFERENCES public.auth_user(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (intent_id, request_key),
  UNIQUE (connection_id,external_ref),
  FOREIGN KEY (organization_id,connection_id) REFERENCES public.pay_connection(organization_id,id),
  FOREIGN KEY (organization_id,intent_id) REFERENCES public.pay_intent(organization_id,id)
);
CREATE UNIQUE INDEX pay_external_refund_pending ON public.pay_external_refund(intent_id,charge_ref)
  WHERE state IN ('requested','waiting_external','reported');

DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['pay_manual_receipt','pay_external_refund'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',item);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',item);
    EXECUTE format('CREATE POLICY maintenance ON public.%I TO vista_migrate USING (true) WITH CHECK (true)',item);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',item);
  END LOOP;
END $$;

CREATE FUNCTION vista_private.pay_manual_receive(target uuid, intent uuid, ref text, cents integer, paid_at timestamptz, trace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; r public.pay_manual_receipt%ROWTYPE;
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'finance.receive') THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target,0));
  SELECT * INTO p FROM public.pay_intent WHERE organization_id=target AND id=intent AND provider='manual_pix' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.pay_connection WHERE organization_id=target AND id=p.connection_id AND account_ref=p.account_ref FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO r FROM public.pay_manual_receipt WHERE intent_id=p.id;
  IF FOUND AND r.transaction_ref=ref AND EXISTS(SELECT FROM public.pay_ledger
    WHERE intent_id=p.id AND movement_ref=ref AND amount_cents=cents AND provider_paid_at=paid_at) THEN
    RETURN jsonb_build_object('state',p.state,'application',p.application);
  END IF;
  IF FOUND OR ref !~ '^[A-Za-z0-9_.:-]{1,140}$' OR cents<>p.expected_cents
    OR paid_at < p.created_at OR paid_at>clock_timestamp() THEN
    RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_manual_conflict';
  END IF;
  INSERT INTO public.pay_manual_receipt(organization_id,intent_id,connection_id,transaction_ref,actor_id)
    VALUES(target,p.id,c.id,ref,vista_private.actor_id());
  UPDATE public.pay_intent SET provider_charge=ref WHERE id=p.id RETURNING * INTO p;
  PERFORM vista_private.pay_record_receipt(p,c,jsonb_build_object('amountCents',cents,'id',ref,'receiptRef',ref,'paidAt',paid_at),trace);
  PERFORM vista_private.pay_audit(target,p.id,'manual_pix_confirmed',trace,vista_private.actor_id());
  SELECT * INTO p FROM public.pay_intent WHERE id=p.id;
  RETURN jsonb_build_object('state',p.state,'application',p.application);
END $$;

CREATE FUNCTION vista_private.pay_external_refund_command(target uuid, intent uuid, charge text, request_id uuid,
  action text, cents integer, note text, external text, trace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; r public.pay_external_refund%ROWTYPE; balance bigint;
  actor uuid := vista_private.actor_id(); expected_state text;
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,actor,'finance.adjust') THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || target,0));
  SELECT * INTO p FROM public.pay_intent WHERE organization_id=target AND id=intent
    AND provider IN ('infinitepay','manual_pix') FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.pay_connection WHERE organization_id=target AND id=p.connection_id FOR SHARE;
  SELECT * INTO r FROM public.pay_external_refund WHERE intent_id=p.id AND request_key=request_id FOR UPDATE;
  IF action='request' AND NOT FOUND THEN
    SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount_cents ELSE -amount_cents END),0) INTO balance
      FROM public.pay_ledger WHERE intent_id=p.id AND charge_ref=charge;
    IF cents<=0 OR cents>balance THEN RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_manual_conflict'; END IF;
    INSERT INTO public.pay_external_refund(organization_id,intent_id,connection_id,charge_ref,request_key,amount_cents,reason,state,requested_by)
      VALUES(target,p.id,c.id,charge,request_id,cents,note,'requested',actor) RETURNING * INTO r;
  ELSIF NOT FOUND OR r.charge_ref<>charge THEN RETURN NULL;
  ELSIF action='request' THEN
    IF (r.amount_cents,r.reason) IS DISTINCT FROM (cents,note) THEN
      RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_manual_conflict';
    END IF;
    RETURN to_jsonb(r);
  ELSE
    expected_state:=CASE action WHEN 'wait' THEN 'waiting_external' WHEN 'report' THEN 'reported'
      WHEN 'verify' THEN 'verified' WHEN 'dispute' THEN 'discrepancy' END;
    IF r.state=expected_state AND (action NOT IN ('report','verify') OR r.external_ref=external) THEN RETURN to_jsonb(r); END IF;
    IF action='wait' AND r.state='requested' THEN
      UPDATE public.pay_external_refund SET state=expected_state WHERE id=r.id RETURNING * INTO r;
    ELSIF action='report' AND r.state='waiting_external' AND external ~ '^[A-Za-z0-9_.:-]{1,140}$' THEN
      UPDATE public.pay_external_refund SET state=expected_state,external_ref=external,reported_by=actor WHERE id=r.id RETURNING * INTO r;
    ELSIF action='verify' AND r.state='reported' AND r.reported_by<>actor AND r.external_ref=external AND r.amount_cents=cents THEN
      PERFORM vista_private.pay_record_refund(p,c,r.charge_ref,jsonb_build_object('status','done','amountCents',cents,
        'reference','external:' || external),trace);
      IF NOT EXISTS(SELECT FROM public.pay_ledger WHERE intent_id=p.id AND charge_ref=r.charge_ref
        AND movement_ref='external:' || external AND kind='refund' AND amount_cents=cents) THEN
        RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_manual_conflict';
      END IF;
      UPDATE public.pay_external_refund SET state=expected_state,verified_by=actor WHERE id=r.id RETURNING * INTO r;
    ELSIF action='dispute' AND r.state IN ('waiting_external','reported') THEN
      UPDATE public.pay_external_refund SET state=expected_state WHERE id=r.id RETURNING * INTO r;
      PERFORM vista_private.pay_review_record(c,p.id,r.charge_ref,'external_refund_discrepancy',trace);
    ELSE RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pay_manual_conflict';
    END IF;
  END IF;
  PERFORM vista_private.pay_audit(target,p.id,'external_refund_' || r.state,trace,actor);
  RETURN to_jsonb(r);
END $$;

ALTER FUNCTION vista_private.pay_request_refund(uuid,uuid,uuid,integer,text,uuid) RENAME TO pay_request_pix_refund;
REVOKE ALL ON FUNCTION vista_private.pay_request_pix_refund(uuid,uuid,uuid,integer,text,uuid) FROM vista_app;
CREATE FUNCTION vista_private.pay_request_refund(target uuid, intent uuid, key uuid, cents integer, reason text, trace uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.pay_request_pix_refund(target,intent,key,cents,reason,trace)
  WHERE EXISTS(SELECT FROM public.pay_intent WHERE id=intent AND organization_id=target AND provider IN ('asaas','simulated'))
$$;

REVOKE ALL ON FUNCTION vista_private.pay_manual_receive(uuid,uuid,text,integer,timestamptz,uuid),
  vista_private.pay_external_refund_command(uuid,uuid,text,uuid,text,integer,text,text,uuid),
  vista_private.pay_request_refund(uuid,uuid,uuid,integer,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_manual_receive(uuid,uuid,text,integer,timestamptz,uuid),
  vista_private.pay_external_refund_command(uuid,uuid,text,uuid,text,integer,text,text,uuid),
  vista_private.pay_request_refund(uuid,uuid,uuid,integer,text,uuid) TO vista_app;

CREATE TABLE public.pay_demo_charge (
  id text PRIMARY KEY CHECK (id ~ '^sim_[0-9a-f]{32}$'),
  organization_id uuid NOT NULL,
  intent_id uuid NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'payable' CHECK (status IN ('payable','received','cancelled')),
  received_at timestamptz,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,intent_id) REFERENCES public.pay_intent(organization_id,id)
);
ALTER TABLE public.pay_demo_charge ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_demo_charge FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance ON public.pay_demo_charge TO vista_migrate USING (true) WITH CHECK (true);
REVOKE ALL ON public.pay_demo_charge FROM PUBLIC;

CREATE FUNCTION vista_private.demo_pay_provider(connection uuid, lookup text, operation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; charge public.pay_demo_charge%ROWTYPE;
BEGIN
  SELECT i.* INTO p FROM public.pay_intent i JOIN public.pay_connection c
    ON c.id=i.connection_id AND c.organization_id=i.organization_id
    JOIN public.organization o ON o.id=i.organization_id
    LEFT JOIN public.pay_demo_charge q ON q.intent_id=i.id
    WHERE c.id=connection AND c.provider='simulated' AND c.environment='local' AND c.credential_ref='aline-demo'
      AND o.slug='vista-aline-demo' AND (i.external_reference=lookup OR q.id=lookup) FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF operation='create' AND p.state='issuing' THEN
    INSERT INTO public.pay_demo_charge(id,organization_id,intent_id) VALUES('sim_' || replace(p.id::text,'-',''),p.organization_id,p.id)
      ON CONFLICT (intent_id) DO NOTHING;
  ELSIF operation='cancel' THEN
    UPDATE public.pay_demo_charge SET status='cancelled' WHERE intent_id=p.id AND status='payable';
  END IF;
  SELECT * INTO charge FROM public.pay_demo_charge WHERE intent_id=p.id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('id',charge.id,'externalReference',p.external_reference,'method','PIX','currency','BRL',
    'amountCents',p.expected_cents,'netCents',CASE WHEN charge.status='received' THEN p.expected_cents END,
    'status',charge.status,'receiptRef',CASE WHEN charge.status='received' THEN 'pix_' || charge.id END,
    'paidAt',CASE WHEN charge.received_at IS NOT NULL THEN to_char(charge.received_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END,
    'paidDate',NULL);
END $$;

CREATE FUNCTION vista_private.demo_pay_receive(intent uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; charge public.pay_demo_charge%ROWTYPE; inbound uuid;
BEGIN
  SELECT i.* INTO p FROM public.pay_intent i JOIN public.pay_connection c
    ON i.connection_id=c.id AND i.organization_id=c.organization_id JOIN public.organization o ON o.id=i.organization_id
    WHERE i.id=intent AND c.enabled AND c.provider='simulated' AND c.environment='local' AND c.credential_ref='aline-demo'
      AND o.slug='vista-aline-demo' AND vista_private.has_active_vista_saude(o.id) FOR UPDATE OF i;
  IF NOT FOUND OR p.provider_charge IS NULL OR p.state NOT IN ('payable','received','review') THEN RETURN false; END IF;
  SELECT * INTO charge FROM public.pay_demo_charge WHERE intent_id=p.id AND id=p.provider_charge FOR UPDATE;
  IF NOT FOUND OR charge.status='cancelled' THEN RETURN false; END IF;
  IF charge.status='received' THEN RETURN true; END IF;
  UPDATE public.pay_demo_charge SET status='received',received_at=clock_timestamp() WHERE intent_id=p.id;
  INSERT INTO public.pay_inbox(organization_id,connection_id,event_ref,event_type,charge_ref)
    VALUES(p.organization_id,p.connection_id,'demo-receipt-' || p.id,'PAYMENT_RECEIVED',charge.id)
    ON CONFLICT (connection_id,event_ref) DO NOTHING RETURNING id INTO inbound;
  IF inbound IS NOT NULL THEN INSERT INTO public.pay_job(organization_id,inbox_id) VALUES(p.organization_id,inbound); END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.demo_pay_provider(uuid,text,text),vista_private.demo_pay_receive(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.demo_pay_provider(uuid,text,text) TO vista_pay;
GRANT EXECUTE ON FUNCTION vista_private.demo_pay_receive(uuid) TO vista_app;

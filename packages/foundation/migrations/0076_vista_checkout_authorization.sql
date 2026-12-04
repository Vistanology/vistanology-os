CREATE TABLE public.pay_checkout_authorization (
  intent_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  account_ref text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 100),
  authorization_ref text NOT NULL UNIQUE CHECK (authorization_ref ~ '^[A-Za-z0-9_-]{12,100}$'),
  authorized_by uuid NOT NULL REFERENCES public.auth_user(id),
  authorized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL CHECK (expires_at > authorized_at),
  consumed_at timestamptz,
  FOREIGN KEY (organization_id,intent_id) REFERENCES public.pay_intent(organization_id,id),
  FOREIGN KEY (organization_id,connection_id) REFERENCES public.pay_connection(organization_id,id)
);
ALTER TABLE public.pay_checkout_authorization ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_checkout_authorization FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance ON public.pay_checkout_authorization TO vista_migrate USING(true) WITH CHECK(true);
REVOKE ALL ON public.pay_checkout_authorization FROM PUBLIC;

CREATE OR REPLACE FUNCTION vista_private.pay_checkout_claim(include_production boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public.pay_intent%ROWTYPE; c public.pay_connection%ROWTYPE; q public.pay_checkout%ROWTYPE;
  e public.pay_checkout_inbox%ROWTYPE; approval_id uuid; lease_id uuid := gen_random_uuid(); op text; work_id uuid;
BEGIN
  SELECT i.* INTO e FROM public.pay_checkout_inbox i JOIN public.pay_intent j ON j.id=i.intent_id
    WHERE i.completed_at IS NULL AND i.available_at<=clock_timestamp()
      AND (i.lease_until IS NULL OR i.lease_until<=clock_timestamp()) AND j.environment=CASE WHEN include_production THEN 'production' ELSE 'local' END
    ORDER BY i.available_at,i.id LIMIT 1 FOR UPDATE OF i SKIP LOCKED;
  IF FOUND THEN
    UPDATE public.pay_checkout_inbox SET attempts=attempts+1,lease=lease_id,lease_until=clock_timestamp()+interval '60 seconds' WHERE id=e.id;
    SELECT * INTO p FROM public.pay_intent WHERE id=e.intent_id;
    work_id:=e.id; op:='verify';
  ELSE
    SELECT i.* INTO q FROM public.pay_checkout i JOIN public.pay_intent j ON j.id=i.intent_id
      WHERE i.completed_at IS NULL AND (i.lease_until IS NULL OR i.lease_until<=clock_timestamp())
        AND j.environment=CASE WHEN include_production THEN 'production' ELSE 'local' END
        AND (j.environment='local' OR j.state<>'requested' OR j.hold_deadline<=clock_timestamp()
          OR EXISTS (SELECT FROM public.pay_checkout_authorization az WHERE az.intent_id=j.id AND az.organization_id=j.organization_id AND az.connection_id=j.connection_id
            AND az.account_ref=j.account_ref AND az.amount_cents=j.expected_cents AND az.consumed_at IS NULL
            AND az.expires_at>clock_timestamp()))
      ORDER BY j.created_at,i.intent_id LIMIT 1 FOR UPDATE OF i SKIP LOCKED;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO p FROM public.pay_intent WHERE id=q.intent_id FOR UPDATE;
    work_id:=p.id;
    op:=CASE WHEN p.state='issuing' THEN 'unknown'
      WHEN p.state='requested' AND EXISTS (SELECT FROM public.appointment a JOIN public.pay_connection conn ON conn.id=p.connection_id
        WHERE a.id=p.appointment_id AND a.organization_id=p.organization_id AND a.status='pending' AND conn.enabled
          AND conn.account_ref=p.account_ref AND vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp())
          AND vista_private.has_active_vista_saude(a.organization_id)) THEN 'issue'
      ELSE 'skip' END;
    IF op='issue' AND p.environment='production' THEN
      UPDATE public.pay_checkout_authorization az SET consumed_at=clock_timestamp()
      WHERE az.intent_id=p.id AND az.organization_id=p.organization_id AND az.connection_id=p.connection_id
            AND az.account_ref=p.account_ref AND az.amount_cents=p.expected_cents AND az.consumed_at IS NULL
            AND az.expires_at>clock_timestamp() RETURNING az.intent_id INTO approval_id;
      IF approval_id IS NULL THEN RETURN NULL; END IF;
    END IF;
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

ALTER FUNCTION vista_private.pay_checkout_accept(uuid,text,text,text,text) RENAME TO pay_checkout_accept_bound;
REVOKE ALL ON FUNCTION vista_private.pay_checkout_accept_bound(uuid,text,text,text,text) FROM vista_app;
CREATE FUNCTION vista_private.pay_checkout_accept(connection uuid, digest text, order_ref text, invoice text, txn text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN EXISTS (
    SELECT FROM public.pay_intent i WHERE i.connection_id=connection AND i.external_reference=order_ref
      AND (i.environment='local' OR (i.attempts>0 AND EXISTS (
        SELECT FROM public.pay_checkout_authorization az WHERE az.intent_id=i.id AND az.organization_id=i.organization_id
          AND az.connection_id=i.connection_id AND az.account_ref=i.account_ref AND az.amount_cents=i.expected_cents
          AND az.consumed_at IS NOT NULL)))
    ) THEN vista_private.pay_checkout_accept_bound(connection,digest,order_ref,invoice,txn)
    ELSE false END
$$;
REVOKE ALL ON FUNCTION vista_private.pay_checkout_accept(uuid,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.pay_checkout_accept(uuid,text,text,text,text) TO vista_app;

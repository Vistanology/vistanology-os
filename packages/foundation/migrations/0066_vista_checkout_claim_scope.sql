CREATE OR REPLACE FUNCTION vista_private.pay_checkout_claim(include_production boolean)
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
      WHEN p.state='requested' AND EXISTS (SELECT FROM public.appointment a JOIN public.pay_connection conn ON conn.id=p.connection_id
        WHERE a.id=p.appointment_id AND a.organization_id=p.organization_id AND a.status='pending' AND conn.enabled
          AND conn.account_ref=p.account_ref AND vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp())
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

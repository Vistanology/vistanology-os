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
    'manualPix', CASE WHEN p.provider='manual_pix' AND p.state='payable' AND a.status='pending'
      AND vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp())
      THEN (SELECT manual_pix_key FROM public.pay_connection WHERE id=p.connection_id AND enabled) END,
    'checkout', CASE WHEN p.provider='infinitepay' AND p.state='payable' AND a.status='pending'
      AND vista_private.scheduling_hold_open(a.hold_expires_at,clock_timestamp())
      AND EXISTS(SELECT FROM public.pay_connection WHERE id=p.connection_id AND enabled)
      THEN (SELECT jsonb_build_object('url',q.url,'expiresAt',p.hold_deadline) FROM public.pay_checkout q
        WHERE q.intent_id=p.id AND q.url IS NOT NULL) END,
    'pix',CASE WHEN p.state='payable' AND a.status='pending' AND a.hold_expires_at>clock_timestamp()
      AND EXISTS(SELECT FROM public.pay_connection WHERE id=p.connection_id AND enabled)
      AND (p.qr->>'expiresAt')::timestamptz>clock_timestamp() THEN p.qr END);
END $$;

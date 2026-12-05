ALTER TABLE public.whatsapp_binding DROP CONSTRAINT whatsapp_binding_waba_check;
ALTER TABLE public.whatsapp_binding ADD CONSTRAINT whatsapp_binding_waba_check CHECK (
  (waba ~ '^[0-9]{5,32}$' AND credential_ref<>'wapi-experimental') OR
  (waba ~ '^wapi:[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$' AND credential_ref='wapi-experimental' AND environment='live')
);

CREATE OR REPLACE FUNCTION vista_private.whatsapp_claim_for_scope(use_live boolean, scope_waba text, scope_phone text,
  scope_credential text, scope_sender text, window_started timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE q public.whatsapp_outbox%ROWTYPE; b public.whatsapp_binding%ROWTYPE; c public.whatsapp_contact%ROWTYPE;
  assigned uuid := gen_random_uuid(); open_window boolean;
BEGIN
  SELECT m.* INTO q FROM public.whatsapp_outbox m JOIN public.whatsapp_binding wb ON wb.id=m.binding_id
    WHERE m.available_at<=clock_timestamp() AND (m.status='queued' OR (m.status='sending' AND m.lease_until<=clock_timestamp()))
      AND (window_started IS NULL OR m.available_at>=window_started)
      AND wb.environment=CASE WHEN use_live THEN 'live' ELSE 'local' END
      AND ((scope_waba IS NULL AND wb.waba !~ '^wapi:') OR (wb.waba=scope_waba AND wb.phone_number=scope_phone
        AND wb.credential_ref=scope_credential AND EXISTS (SELECT FROM public.whatsapp_contact wc
          WHERE wc.id=m.contact_id AND wc.binding_id=wb.id AND wc.sender_digest=scope_sender)))
    ORDER BY m.available_at,m.id LIMIT 1 FOR UPDATE OF m SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF q.status='sending' THEN
    UPDATE public.whatsapp_outbox SET status='unknown',lease=NULL,lease_until=NULL WHERE id=q.id;
    RETURN NULL;
  END IF;
  SELECT * INTO b FROM public.whatsapp_binding WHERE id=q.binding_id;
  SELECT * INTO c FROM public.whatsapp_contact WHERE id=q.contact_id;
  open_window:=c.last_inbound_at>clock_timestamp()-interval '24 hours';
  IF NOT b.enabled OR NOT vista_private.has_active_vista_saude(q.organization_id) OR c.consent='opted_out'
    OR (q.source_kind='template' AND c.consent<>'opted_in') OR (q.source_kind<>'template' AND NOT open_window)
    OR (q.source_kind IN ('virtual','staff') AND c.consent<>'opted_in')
    OR (q.source_kind='virtual' AND NOT EXISTS (SELECT FROM public.reception_conversation chat
      WHERE chat.id=q.conversation_id AND chat.state NOT IN ('human','resolved'))) THEN
    UPDATE public.whatsapp_outbox SET status='suppressed' WHERE id=q.id;
    RETURN NULL;
  END IF;
  UPDATE public.whatsapp_outbox SET status='sending',attempts=attempts+1,lease=assigned,lease_until=clock_timestamp()+interval '60 seconds'
    WHERE id=q.id;
  RETURN jsonb_build_object('id',q.id,'lease',assigned,'phone',b.phone_number,'credentialRef',b.credential_ref,
    'sender',c.sender_ciphertext,'fingerprint',c.sender_digest,'kind',q.source_kind,'body',q.body,
    'language',q.template_language,'openWindow',open_window,'consent',c.consent='opted_in');
END $$;

REVOKE ALL ON FUNCTION vista_private.whatsapp_claim_for_scope(boolean,text,text,text,text,timestamptz) FROM PUBLIC;

CREATE OR REPLACE FUNCTION vista_private.whatsapp_claim_bound(use_live boolean, scope_waba text, scope_phone text,
  scope_credential text, scope_sender text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.whatsapp_claim_for_scope(use_live,scope_waba,scope_phone,scope_credential,scope_sender,NULL)
  WHERE scope_waba IS NULL OR scope_waba !~ '^wapi:'
$$;

CREATE OR REPLACE FUNCTION vista_private.whatsapp_claim_wapi(scope_waba text, scope_phone text, scope_sender text, closes_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE attempted integer;
BEGIN
  IF scope_waba IS NULL OR scope_phone IS NULL OR scope_sender IS NULL OR closes_at IS NULL OR
     scope_waba !~ '^wapi:' OR scope_sender !~ '^[0-9a-f]{64}$' OR
     closes_at<=clock_timestamp() OR closes_at>clock_timestamp()+interval '15 minutes' THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(scope_waba,0));
  IF NOT EXISTS (
    SELECT FROM public.whatsapp_binding b WHERE b.waba=scope_waba AND b.phone_number=scope_phone
      AND b.credential_ref='wapi-experimental' AND b.environment='live' AND b.enabled
      AND EXISTS (SELECT FROM public.pay_connection p WHERE p.organization_id=b.organization_id
        AND p.enabled AND p.provider='simulated' AND p.environment='local')
      AND NOT EXISTS (SELECT FROM public.pay_connection p WHERE p.organization_id=b.organization_id
        AND p.enabled AND (p.provider<>'simulated' OR p.environment<>'local'))
  ) THEN RETURN NULL; END IF;
  SELECT coalesce(sum(q.attempts),0) INTO attempted FROM public.whatsapp_outbox q
    JOIN public.whatsapp_binding b ON b.id=q.binding_id
    WHERE b.waba=scope_waba AND b.phone_number=scope_phone AND b.credential_ref='wapi-experimental'
      AND q.available_at>=closes_at-interval '15 minutes';
  IF attempted>=24 THEN RETURN NULL; END IF;
  RETURN vista_private.whatsapp_claim_for_scope(true,scope_waba,scope_phone,'wapi-experimental',scope_sender,closes_at-interval '15 minutes');
END $$;
REVOKE ALL ON FUNCTION vista_private.whatsapp_claim_wapi(text,text,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.whatsapp_claim_wapi(text,text,text,timestamptz) TO vista_worker;

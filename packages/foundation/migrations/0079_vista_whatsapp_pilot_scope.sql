CREATE FUNCTION vista_private.whatsapp_claim_bound(use_live boolean, scope_waba text, scope_phone text, scope_credential text, scope_sender text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE q public.whatsapp_outbox%ROWTYPE; b public.whatsapp_binding%ROWTYPE; c public.whatsapp_contact%ROWTYPE;
  assigned uuid := gen_random_uuid(); open_window boolean;
BEGIN
  SELECT m.* INTO q FROM public.whatsapp_outbox m JOIN public.whatsapp_binding wb ON wb.id=m.binding_id
    WHERE m.available_at<=clock_timestamp() AND (m.status='queued' OR (m.status='sending' AND m.lease_until<=clock_timestamp()))
      AND wb.environment=CASE WHEN use_live THEN 'live' ELSE 'local' END
      AND (scope_waba IS NULL OR (wb.waba=scope_waba AND wb.phone_number=scope_phone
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

REVOKE ALL ON FUNCTION vista_private.whatsapp_claim_bound(boolean,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.whatsapp_claim_bound(boolean,text,text,text,text) TO vista_worker;

CREATE OR REPLACE FUNCTION vista_private.whatsapp_claim(use_live boolean) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.whatsapp_claim_bound(use_live,NULL,NULL,NULL,NULL)
$$;

CREATE FUNCTION vista_private.whatsapp_pilot_bound(scope_waba text, scope_phone text, scope_credential text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT FROM public.whatsapp_binding wb JOIN public.organization org ON org.id=wb.organization_id
    WHERE wb.waba=scope_waba AND wb.phone_number=scope_phone AND wb.credential_ref=scope_credential
      AND wb.environment='live' AND wb.enabled AND org.slug='vista-aline-demo'
      AND vista_private.has_active_vista_saude(org.id)
      AND EXISTS (SELECT FROM public.pay_connection p WHERE p.organization_id=org.id AND p.enabled
        AND p.provider='simulated' AND p.environment='local')
      AND NOT EXISTS (SELECT FROM public.pay_connection p WHERE p.organization_id=org.id AND p.enabled
        AND (p.provider<>'simulated' OR p.environment<>'local'))
  )
$$;
REVOKE ALL ON FUNCTION vista_private.whatsapp_pilot_bound(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.whatsapp_pilot_bound(text,text,text) TO vista_app,vista_worker;

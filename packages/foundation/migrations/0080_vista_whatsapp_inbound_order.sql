CREATE OR REPLACE FUNCTION vista_private.whatsapp_begin(waba_ref text, phone_ref text, event_ref text, fingerprint text,
  encrypted_sender text, occurred timestamptz, preference text, allow_live boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE binding public.whatsapp_binding%ROWTYPE; contact public.whatsapp_contact%ROWTYPE; slug text; event_id uuid; previous_inbound timestamptz;
BEGIN
  SELECT * INTO binding FROM public.whatsapp_binding b WHERE b.waba=waba_ref AND b.phone_number=phone_ref AND b.enabled
    AND (b.environment='local' OR allow_live) AND vista_private.has_active_vista_saude(b.organization_id);
  IF NOT FOUND OR occurred>clock_timestamp()+interval '1 minute' OR occurred<clock_timestamp()-interval '7 days' THEN RETURN NULL; END IF;
  SELECT o.slug INTO slug FROM public.organization o JOIN public.reception_profile p ON p.organization_id=o.id AND p.enabled
    WHERE o.id=binding.organization_id AND o.status='active';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('whatsapp:' || binding.id || ':' || fingerprint,0));
  IF EXISTS(SELECT FROM public.whatsapp_inbox i WHERE i.binding_id=binding.id AND i.external_ref=event_ref AND i.kind='message')
    THEN RETURN NULL; END IF;
  SELECT c.last_inbound_at INTO previous_inbound FROM public.whatsapp_contact c
    WHERE c.binding_id=binding.id AND c.sender_digest=fingerprint;
  INSERT INTO public.whatsapp_contact(organization_id,binding_id,sender_digest,sender_ciphertext,last_inbound_at)
    VALUES(binding.organization_id,binding.id,fingerprint,encrypted_sender,least(occurred,clock_timestamp()))
    ON CONFLICT(binding_id,sender_digest) DO UPDATE SET last_inbound_at=greatest(whatsapp_contact.last_inbound_at,excluded.last_inbound_at)
    RETURNING * INTO contact;
  INSERT INTO public.whatsapp_inbox(organization_id,binding_id,contact_id,external_ref,kind,sender_digest,event_at)
    VALUES(binding.organization_id,binding.id,contact.id,event_ref,'message',fingerprint,occurred)
    ON CONFLICT DO NOTHING RETURNING id INTO event_id;
  IF event_id IS NULL THEN RETURN NULL; END IF;
  IF preference IN ('opted_in','opted_out') AND (contact.consent_at IS NULL OR occurred>contact.consent_at
    OR (occurred=contact.consent_at AND preference='opted_out')) THEN
    UPDATE public.whatsapp_contact SET consent=preference,consent_at=occurred WHERE id=contact.id RETURNING * INTO contact;
  END IF;
  -- Preserve the audit and consent event, but do not apply stale text to the current menu.
  IF previous_inbound IS NOT NULL AND occurred<previous_inbound THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('id',event_id,'contact',contact.id,'slug',slug,
    'conversation',contact.conversation_id,'capability',contact.capability_ciphertext,'consent',contact.consent);
END $$;

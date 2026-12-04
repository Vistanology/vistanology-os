CREATE TABLE public.whatsapp_binding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.reception_profile(organization_id),
  waba text NOT NULL CHECK (waba ~ '^[0-9]{5,32}$'),
  phone_number text NOT NULL CHECK (phone_number ~ '^[0-9]{5,32}$'),
  credential_ref text NOT NULL CHECK (credential_ref ~ '^[A-Za-z0-9_-]{1,80}$'),
  environment text NOT NULL CHECK (environment IN ('local','live')),
  enabled boolean NOT NULL DEFAULT false,
  UNIQUE(waba,phone_number), UNIQUE(organization_id,id)
);

CREATE TABLE public.whatsapp_contact (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  sender_digest text NOT NULL CHECK (sender_digest ~ '^[0-9a-f]{64}$'),
  sender_ciphertext text NOT NULL CHECK (length(sender_ciphertext) BETWEEN 32 AND 150),
  conversation_id uuid,
  capability_ciphertext text,
  consent text NOT NULL DEFAULT 'unknown' CHECK (consent IN ('unknown','opted_in','opted_out')),
  consent_at timestamptz,
  last_inbound_at timestamptz NOT NULL,
  UNIQUE(binding_id,sender_digest), UNIQUE(organization_id,id),
  FOREIGN KEY (organization_id,binding_id) REFERENCES public.whatsapp_binding(organization_id,id),
  FOREIGN KEY (organization_id,conversation_id) REFERENCES public.reception_conversation(organization_id,id),
  CHECK ((conversation_id IS NULL)=(capability_ciphertext IS NULL))
);

CREATE TABLE public.whatsapp_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  contact_id uuid,
  external_ref text NOT NULL CHECK (length(external_ref) BETWEEN 1 AND 256),
  kind text NOT NULL CHECK (kind IN ('message','sent','delivered','read','failed','deleted')),
  sender_digest text NOT NULL,
  event_at timestamptz NOT NULL,
  UNIQUE(binding_id,external_ref,kind),
  FOREIGN KEY (organization_id,binding_id) REFERENCES public.whatsapp_binding(organization_id,id),
  FOREIGN KEY (organization_id,contact_id) REFERENCES public.whatsapp_contact(organization_id,id)
);

CREATE TABLE public.whatsapp_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  conversation_id uuid,
  source_id uuid NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('consent','virtual','staff','template')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4096),
  template_language text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN
    ('queued','sending','accepted','sent','delivered','read','failed','deleted','suppressed','unknown')),
  external_ref text,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0,
  lease uuid,
  lease_until timestamptz,
  UNIQUE(binding_id,external_ref), UNIQUE(contact_id,source_id,source_kind),
  FOREIGN KEY (organization_id,contact_id) REFERENCES public.whatsapp_contact(organization_id,id),
  FOREIGN KEY (organization_id,binding_id) REFERENCES public.whatsapp_binding(organization_id,id),
  FOREIGN KEY (organization_id,conversation_id) REFERENCES public.reception_conversation(organization_id,id)
);
CREATE INDEX whatsapp_outbox_due ON public.whatsapp_outbox(available_at,id) WHERE status IN ('queued','sending');

DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['whatsapp_binding','whatsapp_contact','whatsapp_inbox','whatsapp_outbox'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',item);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',item);
    EXECUTE format('CREATE POLICY maintenance ON public.%I TO vista_migrate USING (true) WITH CHECK (true)',item);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',item);
  END LOOP;
END $$;

CREATE FUNCTION vista_private.whatsapp_begin(waba_ref text, phone_ref text, event_ref text, fingerprint text,
  encrypted_sender text, occurred timestamptz, preference text, allow_live boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE binding public.whatsapp_binding%ROWTYPE; contact public.whatsapp_contact%ROWTYPE; slug text; event_id uuid;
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
  RETURN jsonb_build_object('id',event_id,'contact',contact.id,'slug',slug,
    'conversation',contact.conversation_id,'capability',contact.capability_ciphertext,'consent',contact.consent);
END $$;

CREATE FUNCTION vista_private.whatsapp_complete(event_id uuid, chat uuid, encrypted text, source text, message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE e public.whatsapp_inbox%ROWTYPE;
BEGIN
  SELECT * INTO e FROM public.whatsapp_inbox WHERE id=event_id AND kind='message';
  IF NOT FOUND OR source NOT IN ('consent','virtual') THEN RETURN; END IF;
  IF chat IS NOT NULL THEN
    IF NOT EXISTS(SELECT FROM public.reception_conversation WHERE id=chat AND organization_id=e.organization_id AND channel='whatsapp') THEN RETURN; END IF;
    UPDATE public.whatsapp_contact SET conversation_id=chat,capability_ciphertext=encrypted WHERE id=e.contact_id;
  END IF;
  IF length(message)>0 THEN
    INSERT INTO public.whatsapp_outbox(organization_id,binding_id,contact_id,source_id,conversation_id,source_kind,body)
      VALUES(e.organization_id,e.binding_id,e.contact_id,e.id,chat,source,message) ON CONFLICT DO NOTHING;
  END IF;
END $$;

CREATE FUNCTION vista_private.whatsapp_queue_staff()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.staff_id IS NOT NULL AND NOT NEW.internal THEN
    INSERT INTO public.whatsapp_outbox(organization_id,binding_id,contact_id,source_id,conversation_id,source_kind,body)
      SELECT c.organization_id,c.binding_id,c.id,NEW.id,c.conversation_id,'staff',NEW.response->>'message'
      FROM public.whatsapp_contact c WHERE c.organization_id=NEW.organization_id AND c.conversation_id=NEW.conversation_id
        AND c.consent='opted_in' ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER whatsapp_staff_reply AFTER INSERT ON public.reception_conversation_message
  FOR EACH ROW EXECUTE FUNCTION vista_private.whatsapp_queue_staff();

CREATE FUNCTION vista_private.whatsapp_status_rank(status_value text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE status_value WHEN 'sent' THEN 2 WHEN 'failed' THEN 3 WHEN 'delivered' THEN 4 WHEN 'read' THEN 5 WHEN 'deleted' THEN 6 ELSE 0 END
$$;

CREATE FUNCTION vista_private.whatsapp_delivery(waba_ref text, phone_ref text, event_ref text, fingerprint text,
  delivery_state text, occurred timestamptz, allow_live boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE binding public.whatsapp_binding%ROWTYPE;
BEGIN
  IF vista_private.whatsapp_status_rank(delivery_state)=0 THEN RETURN; END IF;
  SELECT * INTO binding FROM public.whatsapp_binding b WHERE b.waba=waba_ref AND b.phone_number=phone_ref AND b.enabled
    AND (b.environment='local' OR allow_live) AND vista_private.has_active_vista_saude(b.organization_id);
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.whatsapp_inbox(organization_id,binding_id,external_ref,kind,sender_digest,event_at)
    VALUES(binding.organization_id,binding.id,event_ref,delivery_state,fingerprint,occurred) ON CONFLICT DO NOTHING;
  UPDATE public.whatsapp_outbox q SET status=delivery_state FROM public.whatsapp_contact c
    WHERE q.binding_id=binding.id AND q.external_ref=event_ref AND c.id=q.contact_id AND c.sender_digest=fingerprint
      AND vista_private.whatsapp_status_rank(q.status)<vista_private.whatsapp_status_rank(delivery_state);
END $$;

CREATE FUNCTION vista_private.whatsapp_claim(use_live boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE q public.whatsapp_outbox%ROWTYPE; b public.whatsapp_binding%ROWTYPE; c public.whatsapp_contact%ROWTYPE;
  assigned uuid := gen_random_uuid(); open_window boolean;
BEGIN
  SELECT m.* INTO q FROM public.whatsapp_outbox m JOIN public.whatsapp_binding wb ON wb.id=m.binding_id
    WHERE m.available_at<=clock_timestamp() AND (m.status='queued' OR (m.status='sending' AND m.lease_until<=clock_timestamp()))
      AND wb.environment=CASE WHEN use_live THEN 'live' ELSE 'local' END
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

CREATE FUNCTION vista_private.whatsapp_finish(job uuid, lease_token uuid, outcome text, provider_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE q public.whatsapp_outbox%ROWTYPE; result text;
BEGIN
  SELECT * INTO q FROM public.whatsapp_outbox WHERE id=job AND lease=lease_token AND status='sending'
    AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF outcome='accepted' THEN
    SELECT i.kind INTO result FROM public.whatsapp_inbox i JOIN public.whatsapp_contact c ON c.id=q.contact_id
      WHERE i.binding_id=q.binding_id AND i.external_ref=provider_id AND i.sender_digest=c.sender_digest AND i.kind<>'message'
      ORDER BY vista_private.whatsapp_status_rank(i.kind) DESC LIMIT 1;
    result:=coalesce(result,'accepted');
  ELSIF outcome='retry' AND q.attempts<5 THEN result:='queued';
  ELSIF outcome='unknown' THEN result:='unknown';
  ELSE result:='failed';
  END IF;
  UPDATE public.whatsapp_outbox SET status=result,external_ref=provider_id,lease=NULL,lease_until=NULL,
    available_at=clock_timestamp()+make_interval(secs=>10*power(2,q.attempts)) WHERE id=q.id;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.whatsapp_begin(text,text,text,text,text,timestamptz,text,boolean),
  vista_private.whatsapp_complete(uuid,uuid,text,text,text),vista_private.whatsapp_queue_staff(),
  vista_private.whatsapp_delivery(text,text,text,text,text,timestamptz,boolean),
  vista_private.whatsapp_claim(boolean),vista_private.whatsapp_finish(uuid,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.whatsapp_begin(text,text,text,text,text,timestamptz,text,boolean),
  vista_private.whatsapp_complete(uuid,uuid,text,text,text),vista_private.whatsapp_delivery(text,text,text,text,text,timestamptz,boolean) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.whatsapp_claim(boolean),vista_private.whatsapp_finish(uuid,uuid,text,text) TO vista_worker;

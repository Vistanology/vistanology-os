CREATE TABLE public.reception_profile (
  organization_id uuid PRIMARY KEY REFERENCES public.organization(id),
  enabled boolean NOT NULL DEFAULT false,
  publish_address boolean NOT NULL DEFAULT false,
  publish_prices boolean NOT NULL DEFAULT false
);

CREATE TABLE public.reception_conversation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.reception_profile(organization_id),
  channel text NOT NULL CHECK (channel IN ('web','whatsapp')),
  capability_digest text NOT NULL UNIQUE CHECK (capability_digest ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'automated' CHECK (state IN
    ('automated','waiting_customer','waiting_payment','waiting_professional','human','resolved')),
  owner_id uuid REFERENCES public.auth_user(id),
  context_ciphertext text NOT NULL CHECK (length(context_ciphertext) BETWEEN 32 AND 16000),
  version integer NOT NULL DEFAULT 1,
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '7 days',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (organization_id,id)
);

CREATE TABLE public.reception_conversation_message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  message_key uuid NOT NULL,
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  input_label text NOT NULL CHECK (length(input_label) BETWEEN 1 AND 500),
  response jsonb NOT NULL CHECK (octet_length(response::text)<=12000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (conversation_id,message_key),
  FOREIGN KEY (organization_id,conversation_id) REFERENCES public.reception_conversation(organization_id,id)
);

CREATE INDEX reception_conversation_staff ON public.reception_conversation(organization_id,updated_at DESC,id DESC);
CREATE INDEX reception_conversation_history ON public.reception_conversation_message(conversation_id,created_at DESC,id DESC);

DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['reception_profile','reception_conversation','reception_conversation_message'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',item);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',item);
    EXECUTE format('CREATE POLICY maintenance ON public.%I TO vista_migrate USING (true) WITH CHECK (true)',item);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',item);
  END LOOP;
END $$;

CREATE FUNCTION vista_private.reception_chat_start(slug text, digest text, origin_channel text, encrypted text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE chat uuid;
BEGIN
  INSERT INTO public.reception_conversation(organization_id,channel,capability_digest,context_ciphertext)
    SELECT ctx.tenant,origin_channel,digest,encrypted FROM vista_private.public_context(slug) ctx
    JOIN public.reception_profile rp ON rp.organization_id=ctx.tenant AND rp.enabled RETURNING id INTO chat;
  RETURN chat;
END $$;

CREATE FUNCTION vista_private.reception_chat_context(slug text, digest text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE chat public.reception_conversation%ROWTYPE;
BEGIN
  SELECT c.* INTO chat FROM public.reception_conversation c
    JOIN public.reception_profile rp ON rp.organization_id=c.organization_id AND rp.enabled
    JOIN vista_private.public_context(slug) ctx ON ctx.tenant=c.organization_id
    WHERE c.capability_digest=digest AND c.expires_at>clock_timestamp() FOR UPDATE OF c;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('id',chat.id,'channel',chat.channel,'state',chat.state,'context',chat.context_ciphertext,'version',chat.version);
END $$;

CREATE FUNCTION vista_private.reception_chat_replay(chat uuid, digest text, key uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('inputDigest',m.input_digest,'response',m.response) FROM public.reception_conversation_message m
  JOIN public.reception_conversation c ON c.id=m.conversation_id AND c.organization_id=m.organization_id
  WHERE c.id=chat AND c.capability_digest=digest AND c.expires_at>clock_timestamp()
    AND m.message_key=key AND vista_private.has_active_vista_saude(c.organization_id)
$$;

CREATE FUNCTION vista_private.reception_chat_turn(chat uuid, digest text, prior_version integer, next_state text,
  encrypted text, key uuid, input_hash text, message_text text, reply jsonb, trace uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE current_chat public.reception_conversation%ROWTYPE;
BEGIN
  SELECT c.* INTO current_chat FROM public.reception_conversation c
    JOIN public.reception_profile rp ON rp.organization_id=c.organization_id AND rp.enabled
    WHERE c.id=chat AND c.capability_digest=digest AND c.version=prior_version
      AND c.expires_at>clock_timestamp() AND vista_private.has_active_vista_saude(c.organization_id) FOR UPDATE OF c;
  IF NOT FOUND OR (current_chat.state='human' AND next_state<>'human') OR next_state IN ('human','resolved') AND next_state<>current_chat.state THEN
    RETURN false;
  END IF;
  INSERT INTO public.reception_conversation_message(organization_id,conversation_id,message_key,input_digest,input_label,response)
    VALUES(current_chat.organization_id,chat,key,input_hash,message_text,reply);
  UPDATE public.reception_conversation SET state=next_state,context_ciphertext=encrypted,version=version+1,updated_at=clock_timestamp()
    WHERE id=chat;
  IF current_chat.state IS DISTINCT FROM next_state AND next_state='waiting_professional' THEN
    INSERT INTO public.audit_event(organization_id,actor_kind,action,resource_id,correlation_id)
      VALUES(current_chat.organization_id,'system','reception.handoff_requested',chat,trace);
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION vista_private.reception_public_info(slug text, procedure_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'address',CASE WHEN rp.publish_address THEN settings.address END,
    'price', CASE WHEN rp.publish_prices THEN
      (SELECT s.price_cents FROM public.clinic_service s WHERE s.organization_id=ctx.tenant AND s.id=procedure_id
        AND s.active AND EXISTS (SELECT FROM public.professional_service ps WHERE ps.organization_id=ctx.tenant
          AND ps.service_id=s.id AND ps.active AND ps.public_enabled))
      END)
  FROM vista_private.public_context(slug) ctx
  JOIN public.reception_profile rp ON rp.organization_id=ctx.tenant AND rp.enabled
  JOIN public.clinic_settings settings ON settings.organization_id=ctx.tenant
$$;

REVOKE ALL ON FUNCTION vista_private.reception_chat_start(text,text,text,text),
  vista_private.reception_chat_context(text,text),vista_private.reception_chat_replay(uuid,text,uuid),
  vista_private.reception_chat_turn(uuid,text,integer,text,text,uuid,text,text,jsonb,uuid),
  vista_private.reception_public_info(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.reception_chat_start(text,text,text,text),
  vista_private.reception_chat_context(text,text),vista_private.reception_chat_replay(uuid,text,uuid),
  vista_private.reception_chat_turn(uuid,text,integer,text,text,uuid,text,text,jsonb,uuid),
  vista_private.reception_public_info(text,uuid) TO vista_app;

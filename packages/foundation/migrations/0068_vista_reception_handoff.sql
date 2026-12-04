ALTER TABLE public.reception_conversation ADD COLUMN resume_state text
  CHECK (resume_state IN ('automated','waiting_customer','waiting_payment'));
ALTER TABLE public.reception_conversation_message ADD COLUMN staff_id uuid REFERENCES public.auth_user(id);
ALTER TABLE public.reception_conversation_message ADD COLUMN internal boolean NOT NULL DEFAULT false;

CREATE FUNCTION vista_private.reception_chat_public_history(chat uuid, digest text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY created_at,id),'[]') FROM (
    SELECT cm.id,cm.created_at,CASE WHEN cm.staff_id IS NULL THEN 'virtual' ELSE 'staff' END AS sender,
      cm.response->>'message' AS message
    FROM public.reception_conversation_message cm JOIN public.reception_conversation c
      ON c.id=cm.conversation_id AND c.organization_id=cm.organization_id
    WHERE c.id=chat AND c.capability_digest=digest AND c.expires_at>clock_timestamp()
      AND NOT cm.internal AND length(cm.response->>'message')>0 AND vista_private.has_active_vista_saude(c.organization_id)
    ORDER BY cm.created_at DESC,cm.id DESC LIMIT 50
  ) m
$$;

CREATE FUNCTION vista_private.reception_staff_read(target uuid, chat uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,vista_private.actor_id(),'reception.view') THEN RETURN NULL; END IF;
  IF chat IS NULL THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.updated_at DESC,c.id DESC),'[]') FROM (
      SELECT id,channel,state,owner_id,updated_at FROM public.reception_conversation WHERE organization_id=target
      ORDER BY updated_at DESC,id DESC LIMIT 50
    ) c);
  END IF;
  RETURN (SELECT jsonb_build_object('id',c.id,'state',c.state,'ownerId',c.owner_id,'channel',c.channel,
    'history',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.created_at,m.id),'[]') FROM (
      SELECT id,input_label,response,staff_id,internal,created_at FROM public.reception_conversation_message
      WHERE organization_id=target AND conversation_id=chat ORDER BY created_at DESC,id DESC LIMIT 100
    ) m))
    FROM public.reception_conversation c WHERE c.id=chat AND c.organization_id=target);
END $$;

CREATE FUNCTION vista_private.reception_staff_command(target uuid, chat uuid, command text, body text, key uuid, fingerprint text, trace uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c public.reception_conversation%ROWTYPE; prior public.reception_conversation_message%ROWTYPE;
  actor uuid := vista_private.actor_id(); result jsonb; next_state text; assignee uuid; restore text;
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,actor,'reception.view')
    OR NOT vista_private.has_organization_permission(target,actor,'appointment.manage') THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.reception_conversation WHERE organization_id=target AND id=chat
    AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO prior FROM public.reception_conversation_message WHERE organization_id=target AND conversation_id=chat AND message_key=key;
  IF FOUND THEN
    IF prior.input_digest<>fingerprint OR prior.staff_id IS DISTINCT FROM actor THEN
      RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='reception_chat_conflict';
    END IF;
    RETURN prior.response;
  END IF;
  next_state:=c.state;
  assignee:=c.owner_id;
  restore:=c.resume_state;
  IF command='take' AND c.state IN ('waiting_professional','waiting_customer','waiting_payment','automated') THEN
    next_state:='human'; assignee:=actor;
    restore:=CASE WHEN c.state='waiting_professional' THEN 'automated' ELSE c.state END;
  ELSIF c.state<>'human' OR c.owner_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='reception_chat_conflict';
  ELSIF command='resume' THEN
    next_state:=coalesce(restore,'automated'); assignee:=NULL; restore:=NULL;
  ELSIF command='resolve' THEN
    next_state:='resolved'; assignee:=NULL; restore:=NULL;
  ELSIF command<>'send' OR length(trim(body)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='reception_chat_conflict';
  END IF;
  result:=jsonb_build_object('state',next_state,'message',CASE WHEN command='send' THEN body ELSE '' END);
  INSERT INTO public.reception_conversation_message(organization_id,conversation_id,message_key,input_digest,
    input_label,response,staff_id,internal)
    VALUES(target,chat,key,fingerprint,command,result,actor,command<>'send');
  UPDATE public.reception_conversation SET state=next_state,owner_id=assignee,resume_state=restore,
    version=version+1,updated_at=clock_timestamp() WHERE id=chat;
  INSERT INTO public.audit_event(organization_id,actor_kind,actor_id,action,resource_id,correlation_id)
    VALUES(target,'account',actor,'reception.handoff_' || command,chat,trace);
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION vista_private.reception_chat_public_history(uuid,text),vista_private.reception_staff_read(uuid,uuid),
  vista_private.reception_staff_command(uuid,uuid,text,text,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.reception_chat_public_history(uuid,text),vista_private.reception_staff_read(uuid,uuid),
  vista_private.reception_staff_command(uuid,uuid,text,text,uuid,text,uuid) TO vista_app;

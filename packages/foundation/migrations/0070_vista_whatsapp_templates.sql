CREATE FUNCTION vista_private.whatsapp_queue_template(target uuid, chat uuid, request_key uuid, template_name text, language text, trace uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c public.whatsapp_contact%ROWTYPE; prior public.whatsapp_outbox%ROWTYPE; actor uuid:=vista_private.actor_id();
BEGIN
  IF target IS DISTINCT FROM vista_private.organization_id() OR NOT vista_private.has_active_vista_saude(target)
    OR NOT vista_private.has_organization_permission(target,actor,'reception.view')
    OR NOT vista_private.has_organization_permission(target,actor,'appointment.manage')
    OR template_name !~ '^[a-z0-9_]{1,100}$' OR language !~ '^[a-z]{2,3}(_[A-Z]{2})?$' THEN RETURN false; END IF;
  SELECT wc.* INTO c FROM public.whatsapp_contact wc JOIN public.whatsapp_binding b
    ON b.id=wc.binding_id AND b.organization_id=target AND b.enabled
    JOIN public.reception_conversation r ON r.id=wc.conversation_id AND r.organization_id=target
    WHERE wc.organization_id=target AND wc.conversation_id=chat AND wc.consent='opted_in'
      AND r.state='human' AND r.owner_id=actor AND r.expires_at>clock_timestamp() FOR UPDATE OF wc;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO prior FROM public.whatsapp_outbox
    WHERE organization_id=target AND contact_id=c.id AND source_id=request_key AND source_kind='template';
  IF FOUND THEN RETURN prior.body=template_name AND prior.template_language=language; END IF;
  INSERT INTO public.whatsapp_outbox(organization_id,contact_id,binding_id,conversation_id,source_id,source_kind,body,template_language)
    VALUES(target,c.id,c.binding_id,chat,request_key,'template',template_name,language);
  INSERT INTO public.audit_event(organization_id,actor_kind,actor_id,action,resource_id,correlation_id)
    VALUES(target,'account',actor,'reception.whatsapp_template_queued',chat,trace);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION vista_private.whatsapp_queue_template(uuid,uuid,uuid,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.whatsapp_queue_template(uuid,uuid,uuid,text,text,uuid) TO vista_app;

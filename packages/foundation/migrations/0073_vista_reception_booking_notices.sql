CREATE TABLE public.reception_booking_link (
  organization_id uuid NOT NULL,
  appointment_id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL,
  FOREIGN KEY (organization_id,appointment_id) REFERENCES public.appointment(organization_id,id),
  FOREIGN KEY (organization_id,conversation_id) REFERENCES public.reception_conversation(organization_id,id)
);
CREATE TABLE public.reception_booking_notice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  UNIQUE(appointment_id),
  FOREIGN KEY (organization_id,appointment_id) REFERENCES public.appointment(organization_id,id)
);
CREATE INDEX reception_notice_due ON public.reception_booking_notice(created_at,id) WHERE completed_at IS NULL;

DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['reception_booking_link','reception_booking_notice'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',item);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',item);
    EXECUTE format('CREATE POLICY maintenance ON public.%I TO vista_migrate USING (true) WITH CHECK (true)',item);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',item);
  END LOOP;
END $$;

CREATE FUNCTION vista_private.reception_link_booking(chat uuid, digest text, booking_digest text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE booking uuid;
BEGIN
  INSERT INTO public.reception_booking_link(organization_id,appointment_id,conversation_id)
    SELECT a.organization_id,a.id,c.id FROM public.reception_conversation c JOIN public.appointment a
      ON a.organization_id=c.organization_id AND a.manage_hash=booking_digest AND a.manage_expires_at>clock_timestamp()
    WHERE c.id=chat AND c.capability_digest=digest AND c.expires_at>clock_timestamp()
      AND (a.booking_origin=c.channel OR (a.booking_origin='web' AND a.pending_reason IS DISTINCT FROM 'payment_hold'))
      AND vista_private.has_active_vista_saude(a.organization_id)
    ON CONFLICT(appointment_id) DO UPDATE SET conversation_id=excluded.conversation_id
      WHERE reception_booking_link.conversation_id=excluded.conversation_id
    RETURNING appointment_id INTO booking;
  RETURN booking IS NOT NULL;
END $$;

CREATE FUNCTION vista_private.reception_capture_booking_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status='pending' AND NEW.status='confirmed' THEN
    INSERT INTO public.reception_booking_notice(organization_id,appointment_id)
      SELECT l.organization_id,l.appointment_id FROM public.reception_booking_link l
      WHERE l.organization_id=NEW.organization_id AND l.appointment_id=NEW.id ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reception_capture_booking_notice AFTER UPDATE OF status ON public.appointment
  FOR EACH ROW EXECUTE FUNCTION vista_private.reception_capture_booking_notice();

CREATE FUNCTION vista_private.reception_notify_booking() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE n public.reception_booking_notice%ROWTYPE; c public.reception_conversation%ROWTYPE; note text:='Seu horário foi confirmado.';
BEGIN
  SELECT * INTO n FROM public.reception_booking_notice WHERE completed_at IS NULL
    ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.reception_booking_notice SET completed_at=clock_timestamp() WHERE id=n.id;
  SELECT chat.* INTO c FROM public.reception_conversation chat JOIN public.reception_booking_link l
    ON l.conversation_id=chat.id AND l.organization_id=chat.organization_id
    JOIN public.reception_profile p ON p.organization_id=chat.organization_id AND p.enabled
    WHERE l.appointment_id=n.appointment_id AND l.organization_id=n.organization_id
      AND chat.expires_at>clock_timestamp() AND vista_private.has_active_vista_saude(chat.organization_id) FOR UPDATE OF chat;
  IF NOT FOUND OR c.state IN ('human','resolved') OR NOT EXISTS(SELECT FROM public.appointment a
    WHERE a.id=n.appointment_id AND a.organization_id=n.organization_id AND a.status='confirmed') THEN RETURN true; END IF;
  IF c.channel='web' THEN
    INSERT INTO public.reception_conversation_message(organization_id,conversation_id,message_key,input_digest,input_label,response)
      VALUES(c.organization_id,c.id,n.id,repeat('0',64),'Confirmação da agenda',jsonb_build_object('message',note))
      ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.whatsapp_outbox(organization_id,contact_id,binding_id,conversation_id,source_id,source_kind,body)
      SELECT c.organization_id,contact.id,contact.binding_id,c.id,n.id,'virtual',note
      FROM public.whatsapp_contact contact WHERE contact.organization_id=c.organization_id AND contact.conversation_id=c.id
        AND contact.consent='opted_in' ON CONFLICT DO NOTHING;
  END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION vista_private.reception_link_booking(uuid,text,text),
  vista_private.reception_capture_booking_notice(),vista_private.reception_notify_booking() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.reception_link_booking(uuid,text,text) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.reception_notify_booking() TO vista_worker;

CREATE OR REPLACE FUNCTION vista_private.reception_notify_booking() RETURNS boolean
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
  IF c.state='waiting_payment' THEN
    UPDATE public.reception_conversation SET state='automated',version=version+1,updated_at=clock_timestamp()
      WHERE id=c.id;
  END IF;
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

-- Reconcile sessions left waiting by the earlier notice worker when there is a confirmed booking.
UPDATE public.reception_conversation c SET state='automated',version=version+1,updated_at=clock_timestamp()
WHERE c.state='waiting_payment' AND EXISTS (
  SELECT FROM public.reception_booking_link l JOIN public.appointment a
    ON a.id=l.appointment_id AND a.organization_id=l.organization_id
  WHERE l.conversation_id=c.id AND l.organization_id=c.organization_id AND a.status='confirmed'
) AND NOT EXISTS (
  SELECT FROM public.reception_booking_link l JOIN public.appointment a
    ON a.id=l.appointment_id AND a.organization_id=l.organization_id
  WHERE l.conversation_id=c.id AND l.organization_id=c.organization_id AND a.status='pending'
    AND a.hold_expires_at>clock_timestamp()
);

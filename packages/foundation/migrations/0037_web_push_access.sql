ALTER TABLE staff_push_subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_push_subscription FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_push_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_push_job FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance ON staff_push_subscription TO vista_migrate USING (true) WITH CHECK (true);
CREATE POLICY maintenance ON staff_push_job TO vista_migrate USING (true) WITH CHECK (true);

CREATE FUNCTION vista_private.staff_push_status(target uuid, browser_session uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT vista_private.finance_access(target, 'organization.view') AND EXISTS (
    SELECT FROM public.staff_push_subscription s JOIN public.auth_session a ON a.id = s.session_id
    WHERE s.organization_id = target AND s.user_id = vista_private.actor_id()
      AND a.user_id = s.user_id AND a.id = browser_session AND a.expires_at > statement_timestamp()
  )
$$;

CREATE FUNCTION vista_private.save_staff_push(target uuid, browser_session uuid, address text, browser_key_value text, secret_value text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := vista_private.actor_id();
BEGIN
  IF NOT vista_private.finance_access(target, 'organization.view') OR NOT EXISTS (
    SELECT FROM public.auth_session WHERE id = browser_session AND user_id = actor AND expires_at > clock_timestamp()
  ) THEN RETURN false; END IF;
  IF address !~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|web[.]push[.]apple[.]com|[a-z0-9]+[.]notify[.]windows[.]com)/'
    OR char_length(address) > 2048 OR browser_key_value !~ '^[A-Za-z0-9_-]{87}$'
    OR secret_value !~ '^[A-Za-z0-9_-]{22}$' THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('push:' || address, 0));
  IF EXISTS (SELECT 1 FROM public.staff_push_subscription s JOIN public.auth_session a ON a.id = s.session_id
    WHERE s.endpoint = address AND s.user_id <> actor AND a.expires_at > clock_timestamp()) THEN RETURN false; END IF;
  DELETE FROM public.staff_push_subscription WHERE endpoint = address OR (session_id = browser_session AND user_id = actor);
  INSERT INTO public.staff_push_subscription (endpoint,organization_id,user_id,session_id,browser_key,auth_secret)
    VALUES (address,target,actor,browser_session,browser_key_value,secret_value);
  RETURN true;
END $$;

CREATE FUNCTION vista_private.remove_staff_push(target uuid, browser_session uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM public.staff_push_subscription
  WHERE organization_id = target AND user_id = vista_private.actor_id() AND session_id = browser_session;
  SELECT true
$$;

CREATE FUNCTION vista_private.queue_staff_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.staff_push_job (organization_id,user_id,notice_id,subscription_id)
    SELECT NEW.organization_id,NEW.user_id,NEW.id,s.id
    FROM public.staff_push_subscription s JOIN public.auth_session a ON a.id = s.session_id
    WHERE s.organization_id = NEW.organization_id AND s.user_id = NEW.user_id
      AND a.user_id = s.user_id AND a.expires_at > statement_timestamp() AND NEW.read_at IS NULL
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER queue_staff_push AFTER INSERT ON staff_notice FOR EACH ROW EXECUTE FUNCTION vista_private.queue_staff_push();

CREATE FUNCTION vista_private.claim_staff_push()
RETURNS TABLE (id uuid, lease uuid, address text, browser_key text, auth_secret text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  picked uuid;
BEGIN
  SELECT j.id INTO picked FROM public.staff_push_job j
   JOIN public.staff_push_subscription s ON (s.organization_id,s.user_id,s.id) = (j.organization_id,j.user_id,j.subscription_id)
   JOIN public.auth_session a ON a.id = s.session_id AND a.user_id = s.user_id
   JOIN public.staff_notice n ON n.id = j.notice_id AND n.organization_id = j.organization_id AND n.user_id = j.user_id
  WHERE j.available_at <= statement_timestamp() AND j.attempts < 4 AND j.created_at > statement_timestamp() - interval '10 minutes'
    AND a.expires_at > statement_timestamp() AND n.read_at IS NULL
    AND vista_private.has_active_vista_saude(j.organization_id)
    AND vista_private.has_organization_permission(j.organization_id,j.user_id,'organization.view')
  ORDER BY j.available_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1;
  IF picked IS NULL THEN RETURN; END IF;
  RETURN QUERY UPDATE public.staff_push_job j SET available_at = statement_timestamp() + interval '45 seconds',
    attempts = j.attempts + 1, lease_token = gen_random_uuid()
  FROM public.staff_push_subscription s
  WHERE j.id = picked AND s.id = j.subscription_id
  RETURNING j.id,j.lease_token,s.endpoint,s.browser_key,s.auth_secret;
END $$;

CREATE FUNCTION vista_private.finish_staff_push(job uuid, lease uuid, result text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  subscription uuid;
BEGIN
  IF result = 'gone' THEN
    DELETE FROM public.staff_push_job WHERE id = job AND lease_token = lease RETURNING subscription_id INTO subscription;
    DELETE FROM public.staff_push_subscription WHERE id = subscription;
  ELSIF result = 'sent' OR result = 'rejected' THEN
    DELETE FROM public.staff_push_job WHERE id = job AND lease_token = lease;
  ELSIF result = 'retry' THEN
    UPDATE public.staff_push_job SET available_at = statement_timestamp() + interval '20 seconds' * attempts, lease_token = NULL
      WHERE id = job AND lease_token = lease;
  END IF;
END $$;

CREATE FUNCTION vista_private.cleanup_staff_push() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM public.staff_push_job WHERE created_at < statement_timestamp() - interval '10 minutes' OR attempts >= 4;
  DELETE FROM public.staff_push_subscription p USING public.auth_session a WHERE p.session_id = a.id AND a.expires_at <= statement_timestamp()
$$;

REVOKE ALL ON FUNCTION vista_private.staff_push_status(uuid,uuid), vista_private.save_staff_push(uuid,uuid,text,text,text),
  vista_private.remove_staff_push(uuid,uuid), vista_private.queue_staff_push(), vista_private.claim_staff_push(),
  vista_private.finish_staff_push(uuid,uuid,text), vista_private.cleanup_staff_push() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.staff_push_status(uuid,uuid), vista_private.save_staff_push(uuid,uuid,text,text,text),
  vista_private.remove_staff_push(uuid,uuid) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.claim_staff_push(), vista_private.finish_staff_push(uuid,uuid,text),
  vista_private.cleanup_staff_push() TO vista_worker;

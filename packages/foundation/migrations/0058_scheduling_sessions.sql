CREATE TABLE scheduling_session (
  session_hash text PRIMARY KEY CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  channel text NOT NULL CHECK (channel IN ('web','whatsapp')),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
ALTER TABLE scheduling_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling_session FORCE ROW LEVEL SECURITY;
CREATE POLICY scheduling_session_maintenance ON scheduling_session TO vista_migrate USING (true) WITH CHECK (true);
CREATE INDEX scheduling_session_expiry ON scheduling_session (expires_at);

CREATE FUNCTION vista_private.create_scheduling_session(session_digest text, origin text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.scheduling_session (session_hash, channel, expires_at)
  VALUES (session_digest, origin, clock_timestamp() + interval '24 hours')
$$;

CREATE FUNCTION vista_private.expire_scheduling_sessions() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM public.scheduling_session s USING (
    SELECT session_hash FROM public.scheduling_session WHERE expires_at <= statement_timestamp()
    ORDER BY expires_at LIMIT 200 FOR UPDATE SKIP LOCKED
  ) due WHERE s.session_hash = due.session_hash
$$;

CREATE OR REPLACE FUNCTION vista_private.book_scheduling_hold(
  lookup text, professional uuid, service uuid, day date, requested_start timestamptz,
  patient_name text, patient_phone text, patient_email text, operation_key uuid, token_hash text, correlation uuid,
  origin text, session_hash text, network_hash text, request_hash text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM FROM public.scheduling_session s
    WHERE s.session_hash = book_scheduling_hold.session_hash AND s.channel = origin
      AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'appointment_invalid_session', MESSAGE = 'Invalid scheduling session';
  END IF;
  IF NOT (network_hash ~ '^[0-9a-f]{64}$' AND request_hash ~ '^[0-9a-f]{64}$' AND token_hash ~ '^[0-9a-f]{64}$') THEN
    RETURN NULL;
  END IF;
  RETURN vista_private.book_public_core(lookup, professional, service, day, requested_start, NULL,
    patient_name, patient_phone, patient_email, operation_key, token_hash, correlation, origin, session_hash, network_hash, request_hash);
END
$$;

REVOKE ALL ON FUNCTION vista_private.create_scheduling_session(text,text), vista_private.expire_scheduling_sessions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vista_private.create_scheduling_session(text,text) TO vista_app;
GRANT EXECUTE ON FUNCTION vista_private.expire_scheduling_sessions() TO vista_worker;

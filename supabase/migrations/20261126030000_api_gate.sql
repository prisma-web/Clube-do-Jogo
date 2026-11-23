-- One round trip for the web proxy's API gate, and a closed set of rate-limit buckets.
--
-- apps/web/src/proxy.ts used to call rpc/session_assured and then rpc/consume_request_limit
-- for every API request. api_gate does both in one call and returns a status the proxy maps
-- to HTTP: 'unauthenticated' -> 401, 'unassured' -> 403, 'limited' -> 429, 'ok' -> continue.
-- A NULL bucket checks the session only (used for the development-only local media route).
--
-- consume_request_limit stored any bucket name it received, so one account could create an
-- unbounded number of request_limits rows. Unknown names are now refused (false) without
-- writing. Known buckets: catalog, invite, checkout, push (web proxy), comment (comment
-- trigger), notes and push-record (personal payload trigger). It stays executable by
-- authenticated so the previous web deployment keeps working during the rollout.
BEGIN;

CREATE OR REPLACE FUNCTION public.consume_request_limit(bucket_name text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cap integer; count_now integer;
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 cap = CASE bucket_name
   WHEN 'catalog' THEN 60 WHEN 'invite' THEN 10 WHEN 'checkout' THEN 5 WHEN 'push' THEN 20
   WHEN 'comment' THEN 20 WHEN 'notes' THEN 20 WHEN 'push-record' THEN 20
   ELSE NULL END;
 IF cap IS NULL THEN RETURN false; END IF;
 INSERT INTO request_limits(bucket, actor, window_start, hits) VALUES (bucket_name, auth.uid(), now(), 1)
 ON CONFLICT (bucket, actor) DO UPDATE SET
  hits = CASE WHEN request_limits.window_start < now() - interval '1 minute' THEN 1 ELSE request_limits.hits + 1 END,
  window_start = CASE WHEN request_limits.window_start < now() - interval '1 minute' THEN now() ELSE request_limits.window_start END
 RETURNING hits INTO count_now;
 RETURN count_now <= cap;
END $$;

CREATE OR REPLACE FUNCTION public.api_gate(bucket_name text DEFAULT NULL) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RETURN 'unauthenticated'; END IF;
 IF NOT session_assured() THEN RETURN 'unassured'; END IF;
 IF bucket_name IS NOT NULL AND NOT consume_request_limit(bucket_name) THEN RETURN 'limited'; END IF;
 RETURN 'ok';
END $$;

REVOKE ALL ON FUNCTION public.consume_request_limit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_request_limit(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.api_gate(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.api_gate(text) TO authenticated;

COMMIT;

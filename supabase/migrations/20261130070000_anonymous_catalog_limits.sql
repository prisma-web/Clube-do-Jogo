-- Rate limit for the catalog read without an account (product decision, 24 Nov 2026: viewing needs no
-- account, doing does). Signed out, the web proxy (apps/web/src/proxy.ts) lets GET requests reach the
-- catalog subset of the API (/api/discover catalog sources, /api/search, /api/platforms/search,
-- /api/games/<id> and its mugshots). Those requests have no auth.uid(), so consume_request_limit cannot
-- count them; this counts them per client address instead, in the database so it holds across
-- serverless instances.
--
--   anonymous_request_limits        one row per (bucket, client key) and minute window, plus one
--                                   global row per bucket ('all') that caps every signed-out caller
--                                   together. RLS on, no policy, no grant: only the function reads it.
--   consume_anonymous_request_limit(client_key, bucket_name)
--                                   SECURITY DEFINER, executable by service_role ONLY. The proxy calls
--                                   it with the service-role key; anon and authenticated cannot, so
--                                   nobody can spend (or probe) another address's quota through
--                                   PostgREST. client_key must be 32 lowercase hex characters: the
--                                   proxy sends HMAC-SHA256(IP) truncated, never the raw address.
--                                   Caps per minute: catalog 60 per client key and 1200 for all
--                                   signed-out callers. Rows older than 10 minutes are purged now and
--                                   then by the function itself.
--
-- Additive and idempotent: one new table and one new function; no existing object or data changes.
BEGIN;

CREATE TABLE IF NOT EXISTS public.anonymous_request_limits (
  bucket text NOT NULL,
  client_key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL,
  CONSTRAINT anonymous_request_limits_pkey PRIMARY KEY (bucket, client_key)
);
ALTER TABLE public.anonymous_request_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.anonymous_request_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_anonymous_request_limit(client_key text, bucket_name text DEFAULT 'catalog')
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE per_client integer; overall integer; count_now integer;
BEGIN
 per_client = CASE bucket_name WHEN 'catalog' THEN 60 ELSE NULL END;
 overall = CASE bucket_name WHEN 'catalog' THEN 1200 ELSE NULL END;
 -- Unknown buckets and malformed keys are refused without writing (no unbounded rows).
 IF per_client IS NULL OR client_key IS NULL OR client_key !~ '^[0-9a-f]{32}$' THEN RETURN false; END IF;
 IF random() < 0.01 THEN
  DELETE FROM anonymous_request_limits WHERE window_start < now() - interval '10 minutes';
 END IF;
 INSERT INTO anonymous_request_limits AS l (bucket, client_key, window_start, hits) VALUES (bucket_name, consume_anonymous_request_limit.client_key, now(), 1)
 ON CONFLICT ON CONSTRAINT anonymous_request_limits_pkey DO UPDATE SET
  hits = CASE WHEN l.window_start < now() - interval '1 minute' THEN 1 ELSE l.hits + 1 END,
  window_start = CASE WHEN l.window_start < now() - interval '1 minute' THEN now() ELSE l.window_start END
 RETURNING l.hits INTO count_now;
 -- Over its own cap: refused without spending the shared quota.
 IF count_now > per_client THEN RETURN false; END IF;
 INSERT INTO anonymous_request_limits AS l (bucket, client_key, window_start, hits) VALUES (bucket_name, 'all', now(), 1)
 ON CONFLICT ON CONSTRAINT anonymous_request_limits_pkey DO UPDATE SET
  hits = CASE WHEN l.window_start < now() - interval '1 minute' THEN 1 ELSE l.hits + 1 END,
  window_start = CASE WHEN l.window_start < now() - interval '1 minute' THEN now() ELSE l.window_start END
 RETURNING l.hits INTO count_now;
 RETURN count_now <= overall;
END $$;

REVOKE ALL ON FUNCTION public.consume_anonymous_request_limit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_anonymous_request_limit(text, text) TO service_role;

COMMIT;

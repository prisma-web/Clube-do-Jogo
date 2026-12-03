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
 IF per_client IS NULL OR client_key IS NULL OR client_key !~ '^[0-9a-f]{32}$' THEN RETURN false; END IF;
 IF random() < 0.01 THEN
  DELETE FROM anonymous_request_limits WHERE window_start < now() - interval '10 minutes';
 END IF;
 INSERT INTO anonymous_request_limits AS l (bucket, client_key, window_start, hits) VALUES (bucket_name, consume_anonymous_request_limit.client_key, now(), 1)
 ON CONFLICT ON CONSTRAINT anonymous_request_limits_pkey DO UPDATE SET
  hits = CASE WHEN l.window_start < now() - interval '1 minute' THEN 1 ELSE l.hits + 1 END,
  window_start = CASE WHEN l.window_start < now() - interval '1 minute' THEN now() ELSE l.window_start END
 RETURNING l.hits INTO count_now;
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

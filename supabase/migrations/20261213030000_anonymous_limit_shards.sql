CREATE OR REPLACE FUNCTION public.consume_anonymous_request_limit(client_key text, bucket_name text DEFAULT 'catalog')
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE per_client integer; overall integer; count_now integer;
BEGIN
 per_client = CASE bucket_name WHEN 'catalog' THEN 60 ELSE NULL END;
 overall = CASE bucket_name WHEN 'catalog' THEN 600 ELSE NULL END;
 IF per_client IS NULL OR client_key IS NULL OR client_key !~ '^[0-9a-f]{32}$' THEN RETURN false; END IF;
 IF (SELECT coalesce(sum(l.hits), 0) FROM anonymous_request_limits l
     WHERE l.bucket = bucket_name AND l.client_key LIKE 'all-%' AND l.window_start >= now() - interval '1 minute') >= overall THEN
  RETURN false;
 END IF;
 IF random() < 0.01 THEN
  DELETE FROM anonymous_request_limits WHERE window_start < now() - interval '10 minutes';
 END IF;
 INSERT INTO anonymous_request_limits AS l (bucket, client_key, window_start, hits) VALUES (bucket_name, consume_anonymous_request_limit.client_key, now(), 1)
 ON CONFLICT ON CONSTRAINT anonymous_request_limits_pkey DO UPDATE SET
  hits = CASE WHEN l.window_start < now() - interval '1 minute' THEN 1 ELSE l.hits + 1 END,
  window_start = CASE WHEN l.window_start < now() - interval '1 minute' THEN now() ELSE l.window_start END
 RETURNING l.hits INTO count_now;
 IF count_now > per_client THEN RETURN false; END IF;
 INSERT INTO anonymous_request_limits AS l (bucket, client_key, window_start, hits) VALUES (bucket_name, 'all-' || floor(random() * 8)::int, now(), 1)
 ON CONFLICT ON CONSTRAINT anonymous_request_limits_pkey DO UPDATE SET
  hits = CASE WHEN l.window_start < now() - interval '1 minute' THEN 1 ELSE l.hits + 1 END,
  window_start = CASE WHEN l.window_start < now() - interval '1 minute' THEN now() ELSE l.window_start END;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.consume_anonymous_request_limit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_anonymous_request_limit(text, text) TO service_role;

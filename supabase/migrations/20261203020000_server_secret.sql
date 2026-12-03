BEGIN;

CREATE OR REPLACE FUNCTION public.server_secret(secret_name text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF secret_name IS NULL OR secret_name NOT IN ('catalog_database_url', 'cron_secret') THEN RETURN NULL; END IF;
 RETURN (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.name = 'web_' || secret_name);
END $$;

REVOKE ALL ON FUNCTION public.server_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.server_secret(text) TO service_role;

COMMIT;

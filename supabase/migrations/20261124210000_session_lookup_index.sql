-- ci: destructive-approved alters the session_assurance policies to evaluate session_assured() once per statement; no data change
BEGIN;
CREATE OR REPLACE FUNCTION public.session_assured() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL
 AND EXISTS(SELECT 1 FROM auth.sessions WHERE id=nullif(auth.jwt()->>'session_id','')::uuid AND user_id=auth.uid() AND (not_after IS NULL OR not_after>now()))
 AND ((auth.jwt()->>'aal')='aal2' OR NOT EXISTS(SELECT 1 FROM auth.mfa_factors WHERE user_id=auth.uid() AND status='verified'));
$$;
DO $$ DECLARE policy record; BEGIN
 FOR policy IN SELECT tablename FROM pg_policies WHERE schemaname='public' AND policyname='session_assurance' LOOP
  EXECUTE format('ALTER POLICY session_assurance ON public.%I USING((SELECT public.session_assured())) WITH CHECK((SELECT public.session_assured()))',policy.tablename);
 END LOOP;
END $$;
COMMIT;

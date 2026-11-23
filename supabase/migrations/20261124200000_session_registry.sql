BEGIN;
CREATE OR REPLACE FUNCTION public.session_assured() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL
 AND EXISTS(SELECT 1 FROM auth.sessions WHERE id::text=auth.jwt()->>'session_id' AND user_id=auth.uid() AND (not_after IS NULL OR not_after>now()))
 AND ((auth.jwt()->>'aal')='aal2' OR NOT EXISTS(SELECT 1 FROM auth.mfa_factors WHERE user_id=auth.uid() AND status='verified'));
$$;
CREATE FUNCTION public.list_own_sessions() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'created_at',created_at,'updated_at',updated_at,'user_agent',left(user_agent,300),'current',id::text=auth.jwt()->>'session_id') ORDER BY created_at DESC),'[]'::jsonb) FROM auth.sessions WHERE user_id=auth.uid() AND (not_after IS NULL OR not_after>now()));
END $$;
REVOKE ALL ON FUNCTION public.list_own_sessions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_own_sessions() TO authenticated;
COMMIT;

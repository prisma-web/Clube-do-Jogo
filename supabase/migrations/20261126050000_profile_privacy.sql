-- Profile and role privacy (security audit: "Every authenticated user can enumerate every
-- profile on the platform").
--
-- profiles: readable by the account itself, by global admins, and by anyone who is an active
-- member of a non-archived club in which the profile's owner has a membership of any status.
-- "Any status" keeps authors who left or were removed visible in comment threads, ranking
-- snapshots and cycle history of that club. Invite previews read the inviter's name through
-- the service role (api/invites/[token]) and are unaffected. A non-co-member opening
-- /perfil/<id> now gets "not found", matching the library privacy model.
--
-- user_roles: readable by the account itself and by global admins only.
-- The policies only narrow visibility; no data changes.
BEGIN;

CREATE OR REPLACE FUNCTION public.visible_profile_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); shared uuid[]; result uuid[];
BEGIN
 IF me IS NULL THEN RETURN '{}'::uuid[]; END IF;
 SELECT array_agg(m.club_id) INTO shared
 FROM club_memberships m JOIN clubs c ON c.id = m.club_id AND c.archived_at IS NULL
 WHERE m.user_id = me AND m.status = 'active';
 IF shared IS NULL THEN RETURN ARRAY[me]; END IF;
 SELECT array_agg(DISTINCT t.user_id) INTO result FROM club_memberships t WHERE t.club_id = ANY(shared);
 RETURN coalesce(result, '{}'::uuid[]) || me;
END $$;
REVOKE ALL ON FUNCTION public.visible_profile_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.visible_profile_ids() TO authenticated, service_role;

DROP POLICY IF EXISTS "Permitir leitura de perfis para autenticados" ON public.profiles;
DROP POLICY IF EXISTS profiles_read_shared ON public.profiles;
CREATE POLICY profiles_read_shared ON public.profiles FOR SELECT TO authenticated USING (
  id = (SELECT auth.uid())
  OR id = ANY ((SELECT public.visible_profile_ids())::uuid[])
  OR (SELECT public.is_admin())
);

DROP POLICY IF EXISTS "Cargos visiveis para autenticados" ON public.user_roles;
DROP POLICY IF EXISTS user_roles_read_own ON public.user_roles;
CREATE POLICY user_roles_read_own ON public.user_roles FOR SELECT TO authenticated USING (
  user_id = (SELECT auth.uid()) OR (SELECT public.is_admin())
);

-- A hand-applied broad SELECT policy would silently keep profiles enumerable; report it.
DO $$
DECLARE extra text;
BEGIN
 SELECT string_agg(tablename || '.' || policyname, ', ') INTO extra FROM pg_policies
 WHERE schemaname = 'public' AND tablename IN ('profiles', 'user_roles') AND permissive = 'PERMISSIVE'
   AND cmd IN ('SELECT', 'ALL') AND policyname NOT IN ('profiles_read_shared', 'user_roles_read_own');
 IF extra IS NOT NULL THEN
  RAISE WARNING 'other permissive read policies still widen profile/role visibility: %', extra;
 END IF;
END $$;

COMMIT;

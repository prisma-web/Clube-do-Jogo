BEGIN;

CREATE OR REPLACE FUNCTION public.club_member_list(target_club uuid, include_banned boolean DEFAULT false)
RETURNS TABLE(user_id uuid, role text, status text, name text, avatar_url text, avatar_crop jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT m.user_id, m.role, m.status, p.name, p.avatar_url, p.avatar_crop
 FROM public.club_memberships m
 LEFT JOIN public.profiles p ON p.id = m.user_id
 WHERE m.club_id = target_club
   AND (m.status = 'active' OR (include_banned AND m.status = 'banned'))
$$;

REVOKE ALL ON FUNCTION public.club_member_list(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_member_list(uuid, boolean) TO authenticated, service_role;

COMMIT;

BEGIN;

CREATE OR REPLACE FUNCTION public.social_profile_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT x.id), '{}'::uuid[]) FROM (
  SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = auth.uid()
  UNION ALL
  SELECT f.follower_id FROM user_follows f WHERE f.followee_id = auth.uid()
  UNION ALL
  SELECT r.target_id FROM follow_requests r WHERE r.requester_id = auth.uid()
  UNION ALL
  SELECT r.requester_id FROM follow_requests r WHERE r.target_id = auth.uid()) x
 WHERE (SELECT session_assured()) AND NOT (x.id = ANY ((SELECT private.blocked_pair_ids())::uuid[]));
$$;

CREATE OR REPLACE FUNCTION private.friend_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT f.id), '{}'::uuid[]) FROM (
  SELECT unnest(my_followee_ids()) AS id
  UNION ALL
  SELECT m.user_id FROM club_memberships m WHERE m.club_id = ANY ((SELECT my_club_ids())::uuid[]) AND m.status = 'active') f
 WHERE f.id <> auth.uid() AND NOT (f.id = ANY ((SELECT private.blocked_pair_ids())::uuid[]));
$$;

COMMIT;

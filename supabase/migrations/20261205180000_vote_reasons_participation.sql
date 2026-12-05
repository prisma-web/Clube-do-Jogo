-- ci: destructive-approved re-creates the vote reason check with two more accepted reasons (a superset of the old list, so every existing row still passes); no data change
BEGIN;

ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS votes_reason_check;
ALTER TABLE public.votes ADD CONSTRAINT votes_reason_check CHECK (
 reason IS NULL OR reason IN ('played_before', 'cannot_run', 'too_expensive', 'too_long', 'played_similar', 'other'));

CREATE OR REPLACE FUNCTION public.club_vote_participation(target_club uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE active club_cycles; target_month text; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF coalesce(club_role(target_club), '') NOT IN ('owner', 'admin') THEN
  RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
 END IF;
 SELECT c.* INTO active FROM club_cycles c WHERE c.club_id = target_club AND c.status = 'active';
 IF active.id IS NULL THEN
  RETURN jsonb_build_object('vote_month', NULL, 'games', '[]'::jsonb, 'members', '[]'::jsonb);
 END IF;
 target_month := to_char(to_date(active.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM');
 WITH ballot AS (
  SELECT DISTINCT v.game_id FROM votes v
  WHERE v.club_id = target_club AND v.vote_month = target_month AND v.choice IN ('would_play', 'neutral', 'would_not_play')
 ), members AS (
  SELECT m.user_id, m.role FROM club_memberships m WHERE m.club_id = target_club AND m.status = 'active'
 ), missing AS (
  SELECT mb.user_id, mb.role,
   coalesce(array_agg(b.game_id ORDER BY b.game_id) FILTER (WHERE b.game_id IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM votes v WHERE v.club_id = target_club AND v.vote_month = target_month
       AND v.user_id = mb.user_id AND v.game_id = b.game_id)), '{}'::uuid[]) AS game_ids
  FROM members mb LEFT JOIN ballot b ON true
  GROUP BY mb.user_id, mb.role
 )
 SELECT jsonb_build_object(
  'vote_month', target_month,
  'games', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'image_url', g.image_url) ORDER BY g.title, g.id)
    FROM ballot b JOIN games g ON g.id = b.game_id), '[]'::jsonb),
  'members', coalesce((SELECT jsonb_agg(jsonb_build_object(
     'id', ms.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
     'role', ms.role, 'missing_game_ids', to_jsonb(ms.game_ids))
    ORDER BY cardinality(ms.game_ids) DESC, coalesce(p.name, 'Membro'), ms.user_id)
    FROM missing ms LEFT JOIN profiles p ON p.id = ms.user_id), '[]'::jsonb))
 INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.club_vote_participation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_vote_participation(uuid) TO authenticated;

COMMIT;

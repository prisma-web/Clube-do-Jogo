BEGIN;

CREATE OR REPLACE FUNCTION public.pending_vote_reminders(target_users uuid[]) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH member AS (
  SELECT m.user_id, m.club_id
  FROM club_memberships m
  WHERE m.user_id = ANY (target_users) AND m.status = 'active'
   AND NOT EXISTS (SELECT 1 FROM account_preferences p WHERE p.user_id = m.user_id AND NOT p.push_enabled)
 ), voting AS (
  SELECT c.id, c.name, c.slug, month.vote_month
  FROM clubs c
  JOIN club_cycles cc ON cc.club_id = c.id AND cc.status = 'active'
  CROSS JOIN LATERAL (SELECT to_char(to_date(cc.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM') AS vote_month) month
  WHERE c.archived_at IS NULL
   AND c.id IN (SELECT member.club_id FROM member)
   AND private.club_vote_state(c.id, month.vote_month) <> 'revealed'
 ), cast_votes AS (
  SELECT v.club_id, v.user_id, v.game_id
  FROM voting
  JOIN votes v ON v.club_id = voting.id AND v.vote_month = voting.vote_month AND v.choice IN ('would_play', 'neutral', 'would_not_play')
 ), ballot AS (
  SELECT cast_votes.club_id, count(DISTINCT cast_votes.game_id) AS games FROM cast_votes GROUP BY cast_votes.club_id
 ), mine AS (
  SELECT cast_votes.club_id, cast_votes.user_id, count(DISTINCT cast_votes.game_id) AS games
  FROM cast_votes GROUP BY cast_votes.club_id, cast_votes.user_id
 ), waiting AS (
  SELECT member.user_id, voting.name, voting.slug, ballot.games - coalesce(mine.games, 0) AS pending
  FROM member
  JOIN voting ON voting.id = member.club_id
  JOIN ballot ON ballot.club_id = member.club_id
  LEFT JOIN mine ON mine.club_id = member.club_id AND mine.user_id = member.user_id
 ), reminder AS (
  SELECT waiting.user_id, sum(waiting.pending)::int AS pending, count(*)::int AS clubs,
   CASE WHEN count(*) = 1 THEN min(waiting.name) END AS club_name,
   CASE WHEN count(*) = 1 THEN min(waiting.slug) END AS club_slug
  FROM waiting WHERE waiting.pending > 0
  GROUP BY waiting.user_id
 )
 SELECT coalesce(jsonb_agg(to_jsonb(reminder) ORDER BY reminder.user_id), '[]'::jsonb) FROM reminder;
$$;

REVOKE ALL ON FUNCTION public.pending_vote_reminders(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pending_vote_reminders(uuid[]) TO service_role;

COMMIT;

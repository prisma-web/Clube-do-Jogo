BEGIN;

CREATE FUNCTION public.club_year_tallies(target_club uuid, target_year integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 WITH cycles AS MATERIALIZED (
  SELECT c.month, c.game_id FROM club_cycles c
  WHERE c.club_id = target_club AND c.month BETWEEN target_year || '-01' AND target_year || '-12'
 ), ranked AS MATERIALIZED (
  SELECT r.target_month, r.game_id, r.position, r.game_id = c.game_id AS chosen
  FROM ranking_snapshots r JOIN cycles c ON c.month = r.target_month
  WHERE r.club_id = target_club
 )
 SELECT jsonb_build_object(
  'chosen', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT r.target_month, r.game_id, r.position, r.vote_count, r.voter_ids, r.would_play_count, r.neutral_count, r.would_not_play_count,
     r.would_play_user_ids, r.neutral_user_ids, r.would_not_play_user_ids
    FROM ranking_snapshots r JOIN cycles c ON c.month = r.target_month AND c.game_id = r.game_id
    WHERE r.club_id = target_club) x),
  'runners_up', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT DISTINCT ON (r.target_month) r.target_month, r.game_id, r.position
    FROM ranked r WHERE NOT r.chosen ORDER BY r.target_month, r.position, r.game_id) x),
  'votes', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT v.user_id, v.game_id, v.vote_month, v.choice, v.reason
    FROM votes v JOIN cycles c ON c.month = v.vote_month AND c.game_id = v.game_id
    WHERE v.club_id = target_club) x),
  'vote_totals', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT v.user_id, v.choice, count(*) AS count FROM votes v
    WHERE v.club_id = target_club AND left(v.vote_month, 4) = target_year::text GROUP BY v.user_id, v.choice) x),
  'comments', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT m.club_month, m.game_id, m.user_id, count(*) AS count
    FROM club_comments m JOIN cycles c ON c.month = m.club_month AND c.game_id = m.game_id
    WHERE m.club_id = target_club GROUP BY m.club_month, m.game_id, m.user_id) x),
  'reactions', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT e.club_month, e.game_id, e.emoji, count(*) AS count
    FROM comment_reactions e JOIN cycles c ON c.month = e.club_month AND c.game_id = e.game_id
    WHERE e.club_id = target_club GROUP BY e.club_month, e.game_id, e.emoji) x));
$function$;
REVOKE ALL ON FUNCTION public.club_year_tallies(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_year_tallies(uuid, integer) TO authenticated, service_role;

COMMIT;

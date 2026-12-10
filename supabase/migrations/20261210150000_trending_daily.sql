BEGIN;

CREATE TABLE IF NOT EXISTS private.trending_snapshot (
 id boolean PRIMARY KEY DEFAULT true CONSTRAINT trending_snapshot_single CHECK (id),
 entries jsonb NOT NULL DEFAULT '[]'::jsonb CONSTRAINT trending_snapshot_entries CHECK (jsonb_typeof(entries) = 'array'),
 computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.trending_snapshot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.trending_snapshot FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trending_signals(window_days integer, half_life_days numeric, min_people integer, min_account_days integer,
  at_most integer DEFAULT 200) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH since AS (SELECT now() - make_interval(days => greatest(1, least(window_days, 90))) AS at, greatest(half_life_days, 0.5) AS half_life,
   now() - make_interval(days => greatest(0, min_account_days)) AS born_before),
 eligible AS (
  SELECT u.id FROM auth.users u, since
  WHERE u.created_at <= since.born_before
   AND (to_jsonb(u)->>'deleted_at') IS NULL
   AND coalesce((to_jsonb(u)->>'banned_until')::timestamptz <= now(), true)
   AND coalesce((to_jsonb(u)->>'is_anonymous')::boolean, false) = false),
 events AS (
  SELECT l.user_id, l.game_id, l.created_at AS at, l.visibility IN ('public', 'followers') AS public, greatest(
   CASE WHEN l.status_after = 'playing' THEN 3
    WHEN l.status_after IN ('finished', 'completed') AND l.played_on >= since.at::date THEN 2.5
    WHEN l.status_after IN ('want', 'paused') THEN 1 ELSE 0 END,
   CASE WHEN l.rating IS NOT NULL OR l.review IS NOT NULL THEN 2 ELSE 0 END,
   CASE WHEN l.liked THEN 1.5 ELSE 0 END) AS weight
  FROM game_logs l, since WHERE l.created_at > since.at
  UNION ALL
  SELECT f.user_id, f.game_id, f.created_at, true, 1.5 FROM favorite_games f, since
  WHERE f.created_at > since.at AND (f.position IS NOT NULL OR NOT f.hidden)
  UNION ALL
  SELECT gl.owner_id, i.game_id, i.added_at, true, 1 FROM game_list_items i JOIN game_lists gl ON gl.id = i.list_id, since
  WHERE i.added_at > since.at AND gl.visibility <> 'private'
  UNION ALL
  SELECT s.user_id, s.game_id, s.updated_at, false,
   CASE s.status WHEN 'playing' THEN 3 WHEN 'finished' THEN 2.5 WHEN 'completed' THEN 2.5 WHEN 'paused' THEN 1 WHEN 'want' THEN 1 ELSE 0 END
  FROM game_statuses s, since WHERE s.updated_at > since.at),
 people AS (
  SELECT e.game_id, bool_or(e.public) AS public,
   max(e.weight * power(0.5, extract(epoch FROM now() - e.at) / 86400 / since.half_life)) AS weight, max(e.at) AS at
  FROM events e JOIN eligible p ON p.id = e.user_id, since WHERE e.weight > 0 GROUP BY e.game_id, e.user_id),
 qualified AS (
  SELECT p.game_id, sum(p.weight) AS weight, count(*) FILTER (WHERE p.public) AS people, max(p.at) AS at
  FROM people p GROUP BY p.game_id HAVING count(*) FILTER (WHERE p.public) >= greatest(min_people, 1)),
 picks AS (
  SELECT c.game_id, 2 * count(DISTINCT c.club_id) AS weight
  FROM club_cycles c JOIN clubs k ON k.id = c.club_id AND k.archived_at IS NULL, since
  WHERE c.game_id IS NOT NULL AND c.started_at > since.at GROUP BY c.game_id)
 SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', t.game_id, 'score', round(t.score::numeric, 4), 'people', t.people)
   ORDER BY t.score DESC, t.at DESC, t.game_id), '[]'::jsonb)
 FROM (SELECT q.game_id, q.weight + coalesce(k.weight, 0) AS score, q.people, q.at
  FROM qualified q LEFT JOIN picks k ON k.game_id = q.game_id JOIN games g ON g.id = q.game_id AND g.custom_club_id IS NULL
  ORDER BY score DESC, q.at DESC, q.game_id LIMIT greatest(1, least(coalesce(at_most, 200), 1000))) t;
$$;

CREATE OR REPLACE FUNCTION public.save_trending_games(entries jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE kept jsonb;
BEGIN
 IF jsonb_typeof(entries) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid entries' USING ERRCODE = '22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', t.game_id, 'people', t.people) ORDER BY t.place), '[]'::jsonb) INTO kept
 FROM (SELECT DISTINCT ON (g.id) g.id AS game_id, e.place,
   CASE WHEN jsonb_typeof(e.item->'people') = 'number' THEN greatest(0, (e.item->>'people')::integer) END AS people
  FROM jsonb_array_elements(entries) WITH ORDINALITY AS e(item, place)
  JOIN games g ON g.id = (e.item->>'game_id')::uuid AND g.custom_club_id IS NULL
  WHERE e.place <= 100
  ORDER BY g.id, e.place) t;
 INSERT INTO private.trending_snapshot (id, entries, computed_at) VALUES (true, kept, now())
 ON CONFLICT (id) DO UPDATE SET entries = EXCLUDED.entries, computed_at = EXCLUDED.computed_at;
 RETURN jsonb_array_length(kept);
END $$;

CREATE OR REPLACE FUNCTION public.trending_games(page_size integer DEFAULT 12) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM private.assure_reader();
 RETURN (
  SELECT coalesce(jsonb_agg(jsonb_build_object('people', t.people, 'game', jsonb_build_object(
    'id', t.id, 'title', t.title, 'image_url', t.image_url, 'release_year', t.release_year)) ORDER BY t.place), '[]'::jsonb)
  FROM (SELECT (e.item->>'people')::integer AS people, e.place, g.id, g.title, g.image_url, g.release_year
   FROM private.trending_snapshot s
   CROSS JOIN LATERAL jsonb_array_elements(s.entries) WITH ORDINALITY AS e(item, place)
   JOIN games g ON g.id = (e.item->>'game_id')::uuid AND g.custom_club_id IS NULL
   WHERE s.computed_at >= now() - interval '3 days'
   ORDER BY e.place LIMIT greatest(1, least(coalesce(page_size, 12), 40))) t);
END $$;

REVOKE ALL ON FUNCTION public.trending_signals(integer, numeric, integer, integer, integer), public.save_trending_games(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trending_signals(integer, numeric, integer, integer, integer), public.save_trending_games(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.trending_games(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trending_games(integer) TO anon, authenticated, service_role;

COMMIT;

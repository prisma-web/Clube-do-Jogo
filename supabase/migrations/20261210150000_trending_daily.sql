BEGIN;

CREATE TABLE IF NOT EXISTS private.trending_snapshot (
 id boolean PRIMARY KEY DEFAULT true CONSTRAINT trending_snapshot_single CHECK (id),
 entries jsonb NOT NULL DEFAULT '[]'::jsonb CONSTRAINT trending_snapshot_entries CHECK (jsonb_typeof(entries) = 'array'),
 computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.trending_snapshot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.trending_snapshot FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trending_signals(window_days integer, half_life_days numeric, at_most integer DEFAULT 200) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH since AS (SELECT now() - make_interval(days => greatest(1, least(window_days, 90))) AS at, greatest(half_life_days, 0.5) AS half_life),
 events AS (
  SELECT s.user_id, s.game_id, s.updated_at AS at,
   CASE s.status WHEN 'playing' THEN 3 WHEN 'finished' THEN 2.5 WHEN 'completed' THEN 2.5 WHEN 'paused' THEN 1 WHEN 'want' THEN 1 ELSE 0 END AS weight
  FROM game_statuses s, since WHERE s.updated_at > since.at
  UNION ALL
  SELECT l.user_id, l.game_id, l.created_at, greatest(
   CASE WHEN l.status_after = 'playing' THEN 3
    WHEN l.status_after IN ('finished', 'completed') AND l.played_on >= since.at::date THEN 2.5 ELSE 0 END,
   CASE WHEN l.rating IS NOT NULL OR l.review IS NOT NULL THEN 2 ELSE 0 END,
   CASE WHEN l.liked THEN 1.5 ELSE 0 END)
  FROM game_logs l, since WHERE l.created_at > since.at AND (l.implied OR l.visibility <> 'private')
  UNION ALL
  SELECT f.user_id, f.game_id, f.created_at, 1.5 FROM favorite_games f, since
  WHERE f.created_at > since.at AND (f.position IS NOT NULL OR NOT f.hidden)
  UNION ALL
  SELECT gl.owner_id, i.game_id, i.added_at, 1 FROM game_list_items i JOIN game_lists gl ON gl.id = i.list_id, since
  WHERE i.added_at > since.at AND gl.visibility <> 'private'),
 people AS (
  SELECT e.game_id, max(e.weight * power(0.5, extract(epoch FROM now() - e.at) / 86400 / since.half_life)) AS weight, max(e.at) AS at
  FROM events e, since WHERE e.weight > 0 GROUP BY e.game_id, e.user_id),
 per_game AS (
  SELECT p.game_id, sum(p.weight) AS weight, count(*) AS people, max(p.at) AS at FROM people p GROUP BY p.game_id),
 picks AS (
  SELECT c.game_id, 2 * count(DISTINCT c.club_id) AS weight, max(c.started_at) AS at
  FROM club_cycles c WHERE c.status = 'active' AND c.game_id IS NOT NULL GROUP BY c.game_id),
 scored AS (
  SELECT coalesce(p.game_id, k.game_id) AS game_id, coalesce(p.weight, 0) + coalesce(k.weight, 0) AS score,
   coalesce(p.people, 0) AS people, greatest(p.at, k.at) AS latest
  FROM per_game p FULL JOIN picks k ON k.game_id = p.game_id)
 SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', t.game_id, 'score', round(t.score::numeric, 4), 'people', t.people)
   ORDER BY t.score DESC, t.latest DESC, t.game_id), '[]'::jsonb)
 FROM (SELECT s.* FROM scored s JOIN games g ON g.id = s.game_id AND g.custom_club_id IS NULL
  ORDER BY s.score DESC, s.latest DESC, s.game_id LIMIT greatest(1, least(coalesce(at_most, 200), 1000))) t;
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
   ORDER BY e.place LIMIT greatest(1, least(coalesce(page_size, 12), 40))) t);
END $$;

REVOKE ALL ON FUNCTION public.trending_signals(integer, numeric, integer), public.save_trending_games(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trending_signals(integer, numeric, integer), public.save_trending_games(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.trending_games(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trending_games(integer) TO anon, authenticated, service_role;

COMMIT;

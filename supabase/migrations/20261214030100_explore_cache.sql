BEGIN;

CREATE TABLE IF NOT EXISTS private.explore_cache (
 cache_key text PRIMARY KEY,
 payload jsonb NOT NULL,
 computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.explore_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.explore_cache FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS explore_cache_age ON private.explore_cache (computed_at);

CREATE OR REPLACE FUNCTION private.explore_cached(target_key text, max_age interval) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT c.payload FROM private.explore_cache c WHERE c.cache_key = target_key AND c.computed_at > now() - max_age;
$$;

CREATE OR REPLACE FUNCTION private.explore_keep(target_key text, fresh jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF fresh IS NOT NULL AND pg_try_advisory_xact_lock(hashtextextended('explore-cache:' || target_key, 0)) THEN
  INSERT INTO private.explore_cache (cache_key, payload, computed_at) VALUES (target_key, fresh, now())
  ON CONFLICT (cache_key) DO UPDATE SET payload = excluded.payload, computed_at = excluded.computed_at;
  IF random() < 0.02 THEN
   DELETE FROM private.explore_cache WHERE computed_at < now() - interval '1 day';
  END IF;
 END IF;
 RETURN fresh;
END $$;

CREATE OR REPLACE FUNCTION private.explore_home_shared() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH locked AS (
  SELECT coalesce(array_agg(p.user_id), '{}'::uuid[]) AS ids FROM account_preferences p WHERE p.profile_locked
 )
 SELECT jsonb_build_object(
  'posts', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'summary', s.summary, 'cover_url', s.cover_url,
     'link', s.link, 'published_at', s.published_at) ORDER BY s.published_at DESC, s.id), '[]'::jsonb)
    FROM (SELECT * FROM staff_posts WHERE published_at <= now() ORDER BY published_at DESC, id LIMIT 5) s),
  'trending', trending_games(12),
  'reviews', (SELECT coalesce(jsonb_agg(private.log_card(r.l) ORDER BY (r.l).feed_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT x.l FROM (
     SELECT c.l, row_number() OVER (PARTITION BY (c.l).user_id ORDER BY (c.l).feed_at DESC) AS turn FROM (
      SELECT l FROM game_logs l JOIN games g ON g.id = l.game_id AND g.custom_club_id IS NULL, locked
      WHERE l.visibility = 'public' AND l.review IS NOT NULL AND l.feed_at IS NOT NULL AND char_length(l.review) >= 40
        AND NOT (l.user_id = ANY (locked.ids))
      ORDER BY l.feed_at DESC LIMIT 100) c) x
    WHERE x.turn <= 2 ORDER BY (x.l).feed_at DESC, (x.l).id LIMIT 12) r),
  'lists', (SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).updated_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT x.l FROM (
     SELECT c.l, row_number() OVER (PARTITION BY (c.l).owner_id ORDER BY (c.l).updated_at DESC) AS turn FROM (
      SELECT l FROM game_lists l, locked WHERE l.visibility = 'public' AND NOT (l.owner_id = ANY (locked.ids))
        AND private.list_has_games(l.id, 3)
      ORDER BY l.updated_at DESC LIMIT 100) c) x
    WHERE x.turn <= 2 ORDER BY (x.l).updated_at DESC, (x.l).id LIMIT 12) r));
$$;

CREATE OR REPLACE FUNCTION private.without_people(cards jsonb, hidden uuid[], at_most integer) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(jsonb_agg(c.card ORDER BY c.n), '[]'::jsonb)
 FROM (SELECT card, n FROM jsonb_array_elements(coalesce(cards, '[]'::jsonb)) WITH ORDINALITY AS e(card, n)
   WHERE NOT ((card->'user'->>'id')::uuid = ANY (hidden)) ORDER BY n LIMIT at_most) c;
$$;

REVOKE ALL ON FUNCTION private.explore_cached(text, interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.explore_keep(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.explore_home_shared() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.explore_cached(text, interval) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.explore_keep(text, jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.explore_home_shared() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.without_people(jsonb, uuid[], integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.explore_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE
 SET search_path TO 'public'
AS $function$
DECLARE shared jsonb; people jsonb; hidden uuid[]; people_key text := 'home-people:' || coalesce(auth.uid()::text, 'anon');
BEGIN
 PERFORM private.assure_reader();
 shared := coalesce(private.explore_cached('home-shared', interval '5 minutes'),
  private.explore_keep('home-shared', private.explore_home_shared()));
 people := private.explore_cached(people_key, interval '5 minutes');
 IF people IS NULL THEN
  people := private.explore_keep(people_key, coalesce(search_people(sort => 'suggested', page_size => 12)->'items', '[]'::jsonb));
 END IF;
 hidden := CASE WHEN auth.uid() IS NULL THEN '{}'::uuid[] ELSE private.hidden_profile_ids() END;
 RETURN jsonb_build_object(
  'posts', shared->'posts',
  'trending', shared->'trending',
  'reviews', private.without_people(shared->'reviews', hidden, 8),
  'lists', private.without_people(shared->'lists', hidden, 8),
  'people', people);
END $function$;

CREATE OR REPLACE FUNCTION private.explore_friends_fresh()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE since timestamptz := now() - interval '90 days'; friends uuid[]; libraries uuid[];
BEGIN
 friends := private.friend_ids();
 libraries := readable_library_user_ids();
 RETURN jsonb_build_object(
  'friends', cardinality(friends),
  'playing', (SELECT coalesce(jsonb_agg(jsonb_build_object('user', private.person_card(p.user_id), 'since', p.at,
     'game', jsonb_build_object('id', p.game_id, 'title', p.title, 'image_url', p.image_url, 'release_year', p.release_year))
     ORDER BY p.at DESC, p.user_id, p.game_id), '[]'::jsonb)
    FROM (SELECT a.user_id, a.game_id, a.at, g.title, g.image_url, g.release_year FROM (
      SELECT s.user_id, s.game_id, s.status, s.updated_at AS at FROM game_statuses s
      WHERE s.user_id = ANY (friends) AND s.user_id = ANY (libraries)
      UNION ALL
      (SELECT DISTINCT ON (l.user_id, l.game_id) l.user_id, l.game_id, l.status_after, l.created_at FROM game_logs l
       WHERE l.user_id = ANY (friends) AND NOT (l.user_id = ANY (libraries)) AND l.visibility <> 'private' AND l.status_after IS NOT NULL
       ORDER BY l.user_id, l.game_id, l.status_after IN ('playing', 'paused') DESC, l.played_on DESC, l.created_at DESC)) a
     JOIN games g ON g.id = a.game_id AND g.custom_club_id IS NULL
     WHERE a.status = 'playing' AND a.at > since ORDER BY a.at DESC, a.user_id, a.game_id LIMIT 12) p),
  'activity', private.grouped_activity(friends, 12),
  'lists', (SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).created_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT l FROM game_lists l
    WHERE l.owner_id = ANY (friends) AND l.visibility <> 'private' AND private.list_has_games(l.id)
    ORDER BY l.created_at DESC, l.id LIMIT 8) r));
END $function$;
REVOKE ALL ON FUNCTION private.explore_friends_fresh() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.explore_friends_fresh() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.explore_friends()
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE
 SET search_path TO 'public'
AS $function$
DECLARE cache_key text;
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 cache_key := 'friends:' || auth.uid();
 RETURN coalesce(private.explore_cached(cache_key, interval '5 minutes'),
  private.explore_keep(cache_key, private.explore_friends_fresh()));
END $function$;

COMMIT;

BEGIN;

CREATE OR REPLACE FUNCTION private.search_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT btrim(regexp_replace(translate(lower(value),
  'áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż',
  'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz'), '[^a-z0-9]+', ' ', 'g'));
$$;

CREATE OR REPLACE FUNCTION private.matches_search(haystack text, search text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT btrim(coalesce(search, '')) = '' OR (private.search_key(search) <> '' AND NOT EXISTS (
  SELECT 1 FROM unnest(string_to_array(private.search_key(search), ' ')) word
  WHERE (' ' || private.search_key(coalesce(haystack, ''))) NOT LIKE '% ' || word || '%'));
$$;

CREATE INDEX IF NOT EXISTS game_lists_public_recent ON public.game_lists (updated_at DESC, id) WHERE visibility = 'public';
CREATE INDEX IF NOT EXISTS game_logs_public_recent ON public.game_logs (created_at DESC) WHERE visibility = 'public';
CREATE INDEX IF NOT EXISTS game_logs_public_reviews ON public.game_logs (created_at DESC) WHERE visibility = 'public' AND review IS NOT NULL;
CREATE INDEX IF NOT EXISTS favorite_games_recent ON public.favorite_games (created_at DESC);
CREATE INDEX IF NOT EXISTS game_statuses_recent ON public.game_statuses (updated_at DESC);

CREATE TABLE IF NOT EXISTS public.staff_posts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL,
 summary text,
 cover_url text,
 body text NOT NULL DEFAULT '',
 link text,
 published_at timestamptz,
 CONSTRAINT staff_posts_title_limit CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),
 CONSTRAINT staff_posts_summary_limit CHECK (char_length(summary) <= 400),
 CONSTRAINT staff_posts_cover_valid CHECK (char_length(cover_url) <= 2048 AND cover_url ~ '^(https://[^[:space:]]|/[^/\\[:space:]])[^[:space:]]*$'),
 CONSTRAINT staff_posts_body_limit CHECK (char_length(body) <= 50000),
 CONSTRAINT staff_posts_link_valid CHECK (char_length(link) <= 2048 AND link ~ '^(https://[^[:space:]]|/[^/\\[:space:]])[^[:space:]]*$')
);
CREATE INDEX IF NOT EXISTS staff_posts_published ON public.staff_posts (published_at DESC) WHERE published_at IS NOT NULL;
ALTER TABLE public.staff_posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS session_assurance ON public.staff_posts;
CREATE POLICY session_assurance ON public.staff_posts AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));
DROP POLICY IF EXISTS staff_posts_read ON public.staff_posts;
CREATE POLICY staff_posts_read ON public.staff_posts FOR SELECT TO anon, authenticated USING (published_at <= now());
DROP POLICY IF EXISTS staff_posts_admin ON public.staff_posts;
CREATE POLICY staff_posts_admin ON public.staff_posts FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
REVOKE ALL ON public.staff_posts FROM anon, authenticated;
GRANT SELECT ON public.staff_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.staff_posts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_posts TO service_role;

CREATE OR REPLACE FUNCTION private.assure_reader() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT session_assured() THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION private.friend_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT f.id), '{}'::uuid[]) FROM (
  SELECT unnest(my_followee_ids()) AS id
  UNION ALL
  SELECT m.user_id FROM club_memberships m WHERE m.club_id = ANY (my_club_ids()) AND m.status = 'active') f
 WHERE f.id <> auth.uid() AND NOT (f.id = ANY (private.blocked_pair_ids()));
$$;

CREATE OR REPLACE FUNCTION private.person_card(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', target_user, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop)
 FROM (SELECT target_user) t LEFT JOIN profiles p ON p.id = target_user;
$$;

CREATE OR REPLACE FUNCTION private.list_has_games(target_list uuid, at_least integer DEFAULT 1) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT count(*) >= at_least FROM (
  SELECT 1 FROM game_list_items i JOIN games g ON g.id = i.game_id
  WHERE i.list_id = target_list AND g.custom_club_id IS NULL LIMIT at_least) found;
$$;

CREATE OR REPLACE FUNCTION private.listed_people(search text DEFAULT NULL)
RETURNS TABLE (id uuid, name text, bio text, avatar_url text, avatar_crop jsonb, is_self boolean, i_follow boolean, follows_me boolean,
  is_friend boolean, last_public_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH me AS MATERIALIZED (SELECT auth.uid() AS uid, private.friend_ids() AS friends, private.blocked_pair_ids() AS blocked,
   coalesce((SELECT array_agg(f.followee_id) FROM user_follows f WHERE f.follower_id = auth.uid()), '{}') AS followees,
   coalesce((SELECT array_agg(f.follower_id) FROM user_follows f WHERE f.followee_id = auth.uid()), '{}') AS followers),
 people AS (
  SELECT p.id, p.name, p.bio, p.avatar_url, p.avatar_crop, p.id IS NOT DISTINCT FROM me.uid AS is_self, p.id = ANY (me.followees) AS i_follow,
   p.id = ANY (me.followers) AS follows_me, p.id = ANY (me.friends) AS is_friend, greatest(
    (SELECT l.created_at FROM game_logs l WHERE l.user_id = p.id AND l.visibility = 'public' AND is_catalog_game(l.game_id)
     ORDER BY l.created_at DESC LIMIT 1),
    (SELECT gl.created_at FROM game_lists gl WHERE gl.owner_id = p.id AND gl.visibility = 'public' AND private.list_has_games(gl.id)
     ORDER BY gl.created_at DESC LIMIT 1)) AS last_public_at
  FROM me, profiles p WHERE NOT (p.id = ANY (me.blocked)) AND private.matches_search(p.name, search))
 SELECT * FROM people p WHERE p.last_public_at IS NOT NULL OR p.is_self OR p.is_friend OR p.i_follow OR p.follows_me;
$$;

CREATE OR REPLACE FUNCTION private.log_card(l public.game_logs) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT jsonb_build_object('kind', 'log', 'id', l.id, 'created_at', l.created_at, 'user', private.person_card(l.user_id),
  'game', jsonb_build_object('id', g.id, 'title', g.title, 'image_url', g.image_url, 'release_year', g.release_year),
  'log', jsonb_build_object('played_on', l.played_on, 'status_after', l.status_after, 'rating', l.rating, 'liked', l.liked,
   'review', l.review, 'spoiler', l.spoiler, 'platform', l.platform, 'replay', l.replay, 'visibility', l.visibility))
 FROM games g WHERE g.id = l.game_id;
$$;

CREATE OR REPLACE FUNCTION private.list_card(l public.game_lists) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT jsonb_build_object('kind', 'list', 'id', l.id, 'created_at', l.created_at, 'user', private.person_card(l.owner_id),
  'list', jsonb_build_object('id', l.id, 'title', l.title, 'description', l.description, 'ranked', l.ranked, 'visibility', l.visibility,
   'item_count', count(*),
   'covers', coalesce(jsonb_agg(jsonb_build_object('game_id', i.game_id, 'title', i.title, 'image_url', i.image_url)
     ORDER BY i.position) FILTER (WHERE i.place <= 4), '[]'::jsonb)))
 FROM (SELECT i.position, i.game_id, g.title, g.image_url, row_number() OVER (ORDER BY i.position) AS place
       FROM game_list_items i JOIN games g ON g.id = i.game_id AND g.custom_club_id IS NULL WHERE i.list_id = l.id) i;
$$;

CREATE OR REPLACE FUNCTION public.search_lists(search text DEFAULT NULL, genre_patterns text[] DEFAULT NULL, platform_patterns text[] DEFAULT NULL,
  year_from integer DEFAULT NULL, year_to integer DEFAULT NULL, sort text DEFAULT 'recent', page_offset integer DEFAULT 0, page_size integer DEFAULT 24)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public SET plan_cache_mode = force_custom_plan AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 24), 40)); wanted uuid[]; items jsonb;
BEGIN
 PERFORM private.assure_reader();
 IF sort NOT IN ('recent', 'size') THEN RAISE EXCEPTION 'Invalid sort' USING ERRCODE = '22023'; END IF;
 IF coalesce(genre_patterns, platform_patterns) IS NOT NULL OR coalesce(year_from, year_to) IS NOT NULL THEN
  SELECT coalesce(array_agg(g.id), '{}') INTO wanted FROM games g
  WHERE g.custom_club_id IS NULL
   AND (genre_patterns IS NULL OR EXISTS (SELECT 1 FROM unnest(g.genres) x WHERE x ILIKE ANY (genre_patterns)))
   AND (platform_patterns IS NULL OR EXISTS (SELECT 1 FROM unnest(g.platforms) x WHERE x ILIKE ANY (platform_patterns)))
   AND (year_from IS NULL OR g.release_year >= year_from)
   AND (year_to IS NULL OR g.release_year <= year_to);
 END IF;
 SELECT coalesce(jsonb_agg(private.list_card(page.l) ORDER BY page.place), '[]'::jsonb) INTO items FROM (
  SELECT found.l, row_number() OVER () AS place FROM (
   SELECT l FROM game_lists l
   WHERE l.visibility = 'public'
    AND (btrim(coalesce(search, '')) = ''
     OR private.matches_search(concat_ws(' ', l.title, l.description, private.person_card(l.owner_id)->>'name'), search))
    AND CASE WHEN wanted IS NULL THEN private.list_has_games(l.id)
     ELSE EXISTS (SELECT 1 FROM game_list_items i WHERE i.list_id = l.id AND i.game_id = ANY (wanted)) END
   ORDER BY CASE WHEN btrim(coalesce(search, '')) <> '' THEN NOT private.matches_search(l.title, search) END,
    CASE WHEN sort = 'size' THEN (SELECT count(*) FROM game_list_items i WHERE i.list_id = l.id) END DESC,
    l.updated_at DESC, l.id
   LIMIT size + 1 OFFSET greatest(0, coalesce(page_offset, 0))) found) page;
 RETURN jsonb_build_object('items', items - size, 'has_more', jsonb_array_length(items) > size);
END $$;

CREATE OR REPLACE FUNCTION public.search_people(search text DEFAULT NULL, sort text DEFAULT 'active', page_offset integer DEFAULT 0, page_size integer DEFAULT 24)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 24), 40)); typed boolean := btrim(coalesce(search, '')) <> ''; items jsonb;
BEGIN
 PERFORM private.assure_reader();
 IF sort NOT IN ('active', 'name', 'suggested') THEN RAISE EXCEPTION 'Invalid sort' USING ERRCODE = '22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'is_self', p.is_self, 'i_follow', p.i_follow, 'follows_me', p.follows_me,
   'favorites', (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', f.game_id, 'title', f.title, 'image_url', f.image_url) ORDER BY f.place), '[]'::jsonb)
     FROM (SELECT f.game_id, g.title, g.image_url, row_number() OVER (ORDER BY f.position NULLS LAST, f.created_at DESC) AS place
       FROM favorite_games f JOIN games g ON g.id = f.game_id AND g.custom_club_id IS NULL
       WHERE f.user_id = p.id AND (f.position IS NOT NULL OR NOT f.hidden)
       ORDER BY place LIMIT 4) f)) ORDER BY p.place), '[]'::jsonb) INTO items
 FROM (
  SELECT found.*, row_number() OVER () AS place FROM (
   SELECT * FROM private.listed_people(search) x
   WHERE (typed OR NOT x.is_self) AND (sort <> 'suggested' OR NOT (x.is_self OR x.i_follow))
   ORDER BY CASE WHEN typed THEN private.search_key(x.name) NOT LIKE private.search_key(search) || '%' END,
    CASE WHEN sort = 'suggested' THEN x.follows_me::int + x.is_friend::int END DESC,
    CASE WHEN sort <> 'name' THEN x.last_public_at END DESC NULLS LAST,
    private.search_key(x.name), x.id
   LIMIT size + 1 OFFSET greatest(0, coalesce(page_offset, 0))) found) p;
 RETURN jsonb_build_object('items', items - size, 'has_more', jsonb_array_length(items) > size);
END $$;

CREATE OR REPLACE FUNCTION public.trending_games(page_size integer DEFAULT 12) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); since timestamptz := now() - interval '30 days'; shelves game_statuses[] := '{}'; blocked uuid[] := private.blocked_pair_ids();
BEGIN
 PERFORM private.assure_reader();
 IF me IS NOT NULL THEN
  SELECT coalesce(array_agg(s), '{}') INTO shelves FROM game_statuses s WHERE s.updated_at > since AND s.status <> 'abandoned';
 END IF;
 RETURN (
  WITH activity AS MATERIALIZED (
   SELECT a.game_id, count(DISTINCT a.user_id) AS people, max(a.at) AS latest FROM (
    SELECT l.game_id, l.user_id, l.created_at AS at FROM game_logs l WHERE l.visibility = 'public' AND l.created_at > since
    UNION ALL
    SELECT f.game_id, f.user_id, f.created_at FROM favorite_games f
    WHERE f.created_at > since AND (f.position IS NOT NULL OR NOT f.hidden)
    UNION ALL
    SELECT s.game_id, s.user_id, s.updated_at FROM unnest(shelves) s) a
   WHERE a.user_id IS DISTINCT FROM me AND NOT (a.user_id = ANY (blocked))
   GROUP BY a.game_id HAVING count(DISTINCT a.user_id) >= 2)
  SELECT coalesce(jsonb_agg(jsonb_build_object('people', t.people, 'game', jsonb_build_object(
    'id', t.id, 'title', t.title, 'image_url', t.image_url, 'release_year', t.release_year)) ORDER BY t.people DESC, t.latest DESC, t.id), '[]'::jsonb)
  FROM (SELECT a.people, a.latest, g.id, g.title, g.image_url, g.release_year
   FROM activity a JOIN games g ON g.id = a.game_id AND g.custom_club_id IS NULL
   ORDER BY a.people DESC, a.latest DESC, g.id LIMIT greatest(1, least(coalesce(page_size, 12), 40))) t);
END $$;

CREATE OR REPLACE FUNCTION public.explore_home() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
BEGIN
 PERFORM private.assure_reader();
 RETURN jsonb_build_object(
  'posts', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'summary', s.summary, 'cover_url', s.cover_url,
     'link', s.link, 'published_at', s.published_at) ORDER BY s.published_at DESC, s.id), '[]'::jsonb)
    FROM (SELECT * FROM staff_posts WHERE published_at <= now() ORDER BY published_at DESC, id LIMIT 5) s),
  'trending', trending_games(12),
  'reviews', (SELECT coalesce(jsonb_agg(private.log_card(r.l) ORDER BY (r.l).created_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT x.l FROM (
     SELECT c.l, row_number() OVER (PARTITION BY (c.l).user_id ORDER BY (c.l).created_at DESC) AS turn FROM (
      SELECT l FROM game_logs l JOIN games g ON g.id = l.game_id AND g.custom_club_id IS NULL
      WHERE l.visibility = 'public' AND l.review IS NOT NULL AND char_length(l.review) >= 40
      ORDER BY l.created_at DESC LIMIT 100) c) x
    WHERE x.turn <= 2 ORDER BY (x.l).created_at DESC, (x.l).id LIMIT 8) r),
  'lists', (SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).updated_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT x.l FROM (
     SELECT c.l, row_number() OVER (PARTITION BY (c.l).owner_id ORDER BY (c.l).updated_at DESC) AS turn FROM (
      SELECT l FROM game_lists l WHERE l.visibility = 'public' AND private.list_has_games(l.id, 3)
      ORDER BY l.updated_at DESC LIMIT 100) c) x
    WHERE x.turn <= 2 ORDER BY (x.l).updated_at DESC, (x.l).id LIMIT 8) r),
  'people', search_people(sort => 'suggested', page_size => 12)->'items');
END $$;

CREATE OR REPLACE FUNCTION public.explore_friends() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE since timestamptz := now() - interval '90 days'; friends uuid[]; libraries uuid[];
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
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
       ORDER BY l.user_id, l.game_id, l.played_on DESC, l.created_at DESC)) a
     JOIN games g ON g.id = a.game_id AND g.custom_club_id IS NULL
     WHERE a.status = 'playing' AND a.at > since ORDER BY a.at DESC, a.user_id, a.game_id LIMIT 12) p),
  'activity', (SELECT coalesce(jsonb_agg(private.log_card(r.l) ORDER BY (r.l).created_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT l FROM game_logs l JOIN games g ON g.id = l.game_id AND g.custom_club_id IS NULL
    WHERE l.user_id = ANY (friends) AND l.visibility <> 'private' AND (l.rating IS NOT NULL OR l.review IS NOT NULL)
    ORDER BY l.created_at DESC, l.id LIMIT 12) r),
  'lists', (SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).created_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT l FROM game_lists l
    WHERE l.owner_id = ANY (friends) AND l.visibility <> 'private' AND private.list_has_games(l.id)
    ORDER BY l.created_at DESC, l.id LIMIT 8) r));
END $$;

REVOKE ALL ON FUNCTION private.search_key(text), private.matches_search(text, text), private.assure_reader(),
 private.friend_ids(), private.person_card(uuid), private.listed_people(text),
 private.log_card(public.game_logs), private.list_card(public.game_lists),
 private.list_has_games(uuid, integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon;
GRANT EXECUTE ON FUNCTION private.search_key(text), private.matches_search(text, text), private.assure_reader(),
 private.person_card(uuid), private.listed_people(text), private.blocked_pair_ids(),
 private.log_card(public.game_logs), private.list_card(public.game_lists),
 private.list_has_games(uuid, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.friend_ids() TO authenticated, service_role;

REVOKE ALL ON FUNCTION
 public.search_lists(text, text[], text[], integer, integer, text, integer, integer), public.search_people(text, text, integer, integer),
 public.trending_games(integer), public.explore_home(), public.explore_friends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
 public.search_lists(text, text[], text[], integer, integer, text, integer, integer), public.search_people(text, text, integer, integer),
 public.trending_games(integer), public.explore_home() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.explore_friends() TO authenticated, service_role;

COMMIT;

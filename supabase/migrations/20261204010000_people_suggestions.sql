BEGIN;

CREATE OR REPLACE FUNCTION private.last_public_activity(target_user uuid) RETURNS TABLE (at timestamptz)
LANGUAGE sql STABLE AS $$
 SELECT greatest(
  (SELECT l.created_at FROM public.game_logs l WHERE l.user_id = target_user AND l.visibility = 'public' AND public.is_catalog_game(l.game_id)
   ORDER BY l.created_at DESC LIMIT 1),
  (SELECT gl.created_at FROM public.game_lists gl WHERE gl.owner_id = target_user AND gl.visibility = 'public' AND private.list_has_games(gl.id)
   ORDER BY gl.created_at DESC LIMIT 1));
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
   p.id = ANY (me.followers) AS follows_me, p.id = ANY (me.friends) AS is_friend, activity.at AS last_public_at
  FROM me, profiles p CROSS JOIN LATERAL private.last_public_activity(p.id) activity
  WHERE NOT (p.id = ANY (me.blocked)) AND private.matches_search(p.name, search))
 SELECT * FROM people p WHERE p.last_public_at IS NOT NULL OR p.is_self OR p.is_friend OR p.i_follow OR p.follows_me;
$$;

CREATE OR REPLACE FUNCTION private.suggested_people(page_offset integer, page_size integer)
RETURNS TABLE (id uuid, name text, bio text, avatar_url text, avatar_crop jsonb, follows_me boolean, reason jsonb, place bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan AS $$
#variable_conflict use_column
DECLARE me uuid := auth.uid(); today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
 my_clubs uuid[] := my_club_ids(); my_followees uuid[] := my_followee_ids(); skipped uuid[] := private.blocked_pair_ids() || my_followees || me;
BEGIN
 IF me IS NULL THEN RETURN; END IF;
 RETURN QUERY
 WITH clubs_of_mine AS MATERIALIZED (
  SELECT c.id, c.name, (SELECT count(*) FROM club_memberships m WHERE m.club_id = c.id AND m.status = 'active') AS members
  FROM clubs c WHERE c.id = ANY (my_clubs)),
 guides AS MATERIALIZED (
  SELECT g.id, coalesce(p.name, 'Membro') AS name, 1 / ln((SELECT count(*) FROM user_follows f WHERE f.follower_id = g.id) + 2::float8) AS weight
  FROM (SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = me AND f.followee_id = ANY (my_followees)
        ORDER BY f.created_at DESC LIMIT 150) g LEFT JOIN profiles p ON p.id = g.id),
 linked AS MATERIALIZED (
  SELECT l.id, bool_or(l.follower) AS follows_me, coalesce(max(l.club_weight), 0) AS club_weight, max(l.club) AS club,
   coalesce(max(l.guide_weight), 0) AS guide_weight, max(l.guide) AS guide, max(l.guides) AS guides
  FROM (
   SELECT f.follower_id AS id, true AS follower, NULL::float8 AS club_weight, NULL AS club, NULL::float8 AS guide_weight, NULL AS guide, NULL::bigint AS guides
   FROM user_follows f WHERE f.followee_id = me
   UNION ALL
   SELECT m.user_id, false, sum(2 / ln(c.members + 2::float8)), (array_agg(c.name ORDER BY c.members, c.id))[1], NULL, NULL, NULL
   FROM clubs_of_mine c JOIN club_memberships m ON m.club_id = c.id AND m.status = 'active' GROUP BY m.user_id
   UNION ALL
   SELECT f.followee_id, false, NULL, NULL, least(1, sum(g.weight)), (array_agg(g.name ORDER BY g.weight DESC, g.id))[1], count(*)
   FROM guides g JOIN user_follows f ON f.follower_id = g.id GROUP BY f.followee_id) l
  WHERE NOT (l.id = ANY (skipped)) GROUP BY l.id),
 strangers AS (
  SELECT r.id FROM (
   (SELECT l.user_id AS id, l.created_at FROM game_logs l WHERE l.visibility = 'public' AND NOT (l.user_id = ANY (skipped))
    ORDER BY l.created_at DESC LIMIT 3000)
   UNION ALL
   (SELECT gl.owner_id, gl.updated_at FROM game_lists gl WHERE gl.visibility = 'public' AND NOT (gl.owner_id = ANY (skipped))
    ORDER BY gl.updated_at DESC LIMIT 500)) r
  WHERE NOT EXISTS (SELECT 1 FROM linked WHERE linked.id = r.id)
  GROUP BY r.id ORDER BY max(r.created_at) DESC, r.id LIMIT 100),
 pool AS MATERIALIZED (
  SELECT c.*, 0.75 + 0.5 * (hashtextextended(concat(me, c.id, today), 0) & 1023) / 1023.0::float8 AS jitter FROM (
   (SELECT true AS related, l.* FROM linked l ORDER BY l.follows_me DESC, l.club_weight + l.guide_weight DESC, l.id LIMIT 200)
   UNION ALL
   SELECT false, s.id, false, 0, NULL, 0, NULL, NULL FROM strangers s) c),
 tastes AS MATERIALIZED (
  SELECT f.user_id AS id, count(*) AS games, (array_agg(g.title ORDER BY mine.position NULLS LAST, g.title, g.id))[1] AS title
  FROM favorite_games mine JOIN games g ON g.id = mine.game_id AND g.custom_club_id IS NULL
  JOIN favorite_games f ON f.game_id = mine.game_id AND (f.position IS NOT NULL OR NOT f.hidden)
  WHERE mine.user_id = me AND (mine.position IS NOT NULL OR NOT mine.hidden) AND f.user_id = ANY (ARRAY(SELECT pool.id FROM pool))
  GROUP BY f.user_id),
 ranked AS (
  SELECT c.id, c.follows_me,
   CASE WHEN c.follows_me THEN jsonb_build_object('kind', 'follows_me')
    WHEN c.club IS NOT NULL AND c.club_weight >= c.guide_weight THEN jsonb_build_object('kind', 'club', 'name', c.club)
    WHEN c.guide IS NOT NULL THEN jsonb_build_object('kind', 'followed_by', 'name', c.guide, 'others', c.guides - 1)
    WHEN t.title IS NOT NULL THEN jsonb_build_object('kind', 'favorite', 'title', t.title) END AS reason,
   row_number() OVER (ORDER BY c.related DESC, c.jitter * (
     CASE WHEN c.follows_me THEN 2 ELSE 0 END + c.club_weight + c.guide_weight + least(0.3, 0.1 * coalesce(t.games, 0))
     + coalesce(6.0 / (30 + greatest(0, today - activity.at::date)), 0)) DESC, c.id) AS place
  FROM pool c CROSS JOIN LATERAL private.last_public_activity(c.id) activity LEFT JOIN tastes t ON t.id = c.id
  WHERE activity.at IS NOT NULL OR c.follows_me OR c.club IS NOT NULL)
 SELECT p.id, p.name, p.bio, p.avatar_url, p.avatar_crop, r.follows_me, r.reason, r.place
 FROM ranked r JOIN profiles p ON p.id = r.id ORDER BY r.place LIMIT page_size OFFSET page_offset;
END $$;

CREATE OR REPLACE FUNCTION public.search_people(search text DEFAULT NULL, sort text DEFAULT 'active', page_offset integer DEFAULT 0, page_size integer DEFAULT 24)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 24), 40)); start integer := greatest(0, coalesce(page_offset, 0));
 typed boolean := btrim(coalesce(search, '')) <> ''; personal boolean := sort = 'suggested' AND NOT typed AND auth.uid() IS NOT NULL; items jsonb;
BEGIN
 PERFORM private.assure_reader();
 IF sort NOT IN ('active', 'name', 'suggested') THEN RAISE EXCEPTION 'Invalid sort' USING ERRCODE = '22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'is_self', p.is_self, 'i_follow', p.i_follow, 'follows_me', p.follows_me, 'reason', p.reason,
   'favorites', (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', f.game_id, 'title', f.title, 'image_url', f.image_url) ORDER BY f.place), '[]'::jsonb)
     FROM (SELECT f.game_id, g.title, g.image_url, row_number() OVER (ORDER BY f.position NULLS LAST, f.created_at DESC) AS place
       FROM favorite_games f JOIN games g ON g.id = f.game_id AND g.custom_club_id IS NULL
       WHERE f.user_id = p.id AND (f.position IS NOT NULL OR NOT f.hidden)
       ORDER BY place LIMIT 4) f)) ORDER BY p.place), '[]'::jsonb) INTO items
 FROM (
  SELECT found.*, row_number() OVER () AS place FROM (
   SELECT x.id, x.name, x.bio, x.avatar_url, x.avatar_crop, x.is_self, x.i_follow, x.follows_me, NULL::jsonb AS reason
   FROM private.listed_people(search) x
   WHERE NOT personal AND (typed OR NOT x.is_self) AND (sort <> 'suggested' OR NOT (x.is_self OR x.i_follow))
   ORDER BY CASE WHEN typed THEN private.search_key(x.name) NOT LIKE private.search_key(search) || '%' END,
    CASE WHEN sort = 'suggested' THEN x.follows_me::int + x.is_friend::int END DESC,
    CASE WHEN sort <> 'name' THEN x.last_public_at END DESC NULLS LAST,
    private.search_key(x.name), x.id
   LIMIT size + 1 OFFSET start) found
  UNION ALL
  SELECT s.id, s.name, s.bio, s.avatar_url, s.avatar_crop, false, false, s.follows_me, s.reason, s.place
  FROM private.suggested_people(start, size + 1) s WHERE personal) p;
 RETURN jsonb_build_object('items', items - size, 'has_more', jsonb_array_length(items) > size);
END $$;

REVOKE ALL ON FUNCTION private.last_public_activity(uuid), private.suggested_people(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.suggested_people(integer, integer) TO anon, authenticated, service_role;

COMMIT;

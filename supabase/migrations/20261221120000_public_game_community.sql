BEGIN;

CREATE OR REPLACE FUNCTION public.public_game_reviews(target_game uuid, page_offset integer DEFAULT 0, page_size integer DEFAULT 6)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 6), 24)); start integer := greatest(0, least(coalesce(page_offset, 0), 1000)); items jsonb;
BEGIN
 PERFORM private.assure_reader();
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.at, 'user', private.person_card(r.user_id),
   'rating', r.rating, 'review', r.review, 'spoiler', r.spoiler) ORDER BY r.at DESC, r.id), '[]'::jsonb) INTO items
 FROM (
  SELECT l.id, l.user_id, l.rating, l.review, l.spoiler, coalesce(l.feed_at, l.created_at) AS at
  FROM game_logs l JOIN games g ON g.id = l.game_id AND g.custom_club_id IS NULL
  WHERE l.game_id = target_game AND l.visibility = 'public' AND l.review IS NOT NULL
   AND NOT private.is_profile_locked(l.user_id)
  ORDER BY coalesce(l.feed_at, l.created_at) DESC, l.id
  LIMIT size + 1 OFFSET start) r;
 RETURN jsonb_build_object('items', items - size, 'has_more', jsonb_array_length(items) > size);
END $$;

CREATE OR REPLACE FUNCTION public.public_game_lists(target_game uuid, page_offset integer DEFAULT 0, page_size integer DEFAULT 6)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 6), 24)); start integer := greatest(0, least(coalesce(page_offset, 0), 1000)); items jsonb;
BEGIN
 PERFORM private.assure_reader();
 SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).updated_at DESC, (r.l).id), '[]'::jsonb) INTO items
 FROM (
  SELECT l FROM game_lists l
  WHERE l.visibility = 'public' AND NOT private.is_profile_locked(l.owner_id)
   AND EXISTS (SELECT 1 FROM game_list_items i JOIN games g ON g.id = i.game_id AND g.custom_club_id IS NULL
    WHERE i.list_id = l.id AND i.game_id = target_game)
  ORDER BY l.updated_at DESC, l.id
  LIMIT size + 1 OFFSET start) r;
 RETURN jsonb_build_object('items', items - size, 'has_more', jsonb_array_length(items) > size);
END $$;

REVOKE ALL ON FUNCTION public.public_game_reviews(uuid, integer, integer), public.public_game_lists(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_game_reviews(uuid, integer, integer), public.public_game_lists(uuid, integer, integer)
 TO anon, authenticated, service_role;

COMMIT;

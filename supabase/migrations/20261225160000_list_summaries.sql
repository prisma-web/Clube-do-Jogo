BEGIN;

CREATE FUNCTION private.list_covers(list_ids uuid[])
 RETURNS TABLE(list_id uuid, item_count bigint, covers jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 WITH out_of_reach AS MATERIALIZED (
  SELECT i.list_id, i.game_id
  FROM game_list_items i JOIN games g ON g.id = i.game_id
  WHERE i.list_id = ANY (list_ids) AND g.custom_club_id IS NOT NULL
   AND NOT (g.custom_club_id = ANY ((SELECT my_club_ids())::uuid[]))
 ), hidden AS MATERIALIZED (
  SELECT o.list_id, o.game_id FROM out_of_reach o WHERE NOT private.custom_game_history(o.game_id, (SELECT auth.uid()))
 )
 SELECT l.id,
  (SELECT count(*) FROM game_list_items i WHERE i.list_id = l.id) - (SELECT count(*) FROM hidden h WHERE h.list_id = l.id),
  (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'image_url', c.image_url) ORDER BY c.position), '[]'::jsonb)
   FROM (SELECT i.position, g.id, g.title, g.image_url
         FROM game_list_items i JOIN games g ON g.id = i.game_id
         WHERE i.list_id = l.id AND NOT EXISTS (SELECT 1 FROM hidden h WHERE h.list_id = l.id AND h.game_id = i.game_id)
         ORDER BY i.position LIMIT 5) c)
 FROM unnest(list_ids) l(id);
$function$;
REVOKE ALL ON FUNCTION private.list_covers(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.list_covers(uuid[]) TO authenticated, service_role;

CREATE FUNCTION public.list_summaries(target_owner uuid, as_follower boolean DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 WITH shown AS MATERIALIZED (
  SELECT l.* FROM game_lists l
  WHERE l.owner_id = target_owner
   AND (as_follower IS NULL OR (l.owner_id = (SELECT auth.uid()) AND audience_sees_diary(l.visibility, as_follower)))
 )
 SELECT coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('item_count', c.item_count, 'covers', c.covers) ORDER BY s.updated_at DESC), '[]'::jsonb)
 FROM shown s JOIN private.list_covers((SELECT array_agg(shown.id) FROM shown)) c ON c.list_id = s.id;
$function$;
REVOKE ALL ON FUNCTION public.list_summaries(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_summaries(uuid, boolean) TO authenticated, service_role;

COMMIT;

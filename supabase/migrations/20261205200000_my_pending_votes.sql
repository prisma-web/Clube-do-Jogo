BEGIN;

CREATE OR REPLACE FUNCTION public.my_pending_votes() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE
 club record;
 target_month text;
 items jsonb;
 ballot integer;
 missing integer;
 result jsonb := '[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL THEN
  RETURN result;
 END IF;
 FOR club IN
  SELECT c.id, c.name, c.slug, cc.month
  FROM clubs c
  JOIN club_cycles cc ON cc.club_id = c.id AND cc.status = 'active'
  WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
  ORDER BY c.name
 LOOP
  target_month := to_char(to_date(club.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM');
  CONTINUE WHEN private.club_vote_state(club.id, target_month) = 'revealed';
  items := coalesce(public.club_ranking(club.id, target_month) -> 'items', '[]'::jsonb);
  SELECT count(*), count(*) FILTER (WHERE item ->> 'my_choice' IS NULL)
  INTO ballot, missing
  FROM jsonb_array_elements(items) item;
  CONTINUE WHEN missing = 0;
  result := result || jsonb_build_array(jsonb_build_object(
   'club_id', club.id, 'club_name', club.name, 'club_slug', club.slug,
   'vote_month', target_month, 'pending', missing, 'total', ballot));
 END LOOP;
 RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.my_pending_votes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_pending_votes() TO authenticated, service_role;

COMMIT;

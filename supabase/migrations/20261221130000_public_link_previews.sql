BEGIN;

CREATE OR REPLACE FUNCTION public.public_club_card(club_slug text, with_picture boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object(
  'name', c.name,
  'art', coalesce(s.art, (
   WITH RECURSIVE hashed(step, value) AS (
    SELECT 0, 2166136261::bigint
    UNION ALL
    SELECT h.step + 1, ((h.value # ascii(substr(c.id::text, h.step + 1, 1))) * 16777619) & 4294967295
    FROM hashed h WHERE h.step < 36
   )
   SELECT h.value % 10 FROM hashed h WHERE h.step = 36)),
  'version', md5(concat_ws('|', c.name, s.art, s.picture_updated_at)),
  'picture', CASE WHEN with_picture THEN (
   SELECT jsonb_build_object('url', coalesce(p.image_url, p.image_data_url), 'crop', p.crop)
   FROM public.club_pictures p WHERE p.club_id = c.id) END)
 FROM public.clubs c LEFT JOIN public.club_settings s ON s.club_id = c.id
 WHERE char_length(club_slug) <= 64 AND c.slug = club_slug AND c.archived_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.public_club_card(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_club_card(text, boolean) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

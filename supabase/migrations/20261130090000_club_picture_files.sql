BEGIN;

ALTER TABLE public.club_pictures ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.club_pictures ALTER COLUMN image_data_url DROP NOT NULL;

ALTER TABLE public.club_pictures DROP CONSTRAINT IF EXISTS club_pictures_image_url_valid;
ALTER TABLE public.club_pictures ADD CONSTRAINT club_pictures_image_url_valid CHECK (
  image_url IS NULL OR (
    char_length(image_url) <= 2048
    AND image_url ~ '^https://[^/?#[:space:]]+(/[^?#[:space:]]*)?/clubs/[0-9a-f-]{36}/[0-9a-f]{64}\.(webp|jpg|png)$'
    AND strpos(image_url, '/clubs/' || club_id::text || '/') > 0));
ALTER TABLE public.club_pictures DROP CONSTRAINT IF EXISTS club_pictures_one_image;
ALTER TABLE public.club_pictures ADD CONSTRAINT club_pictures_one_image CHECK (num_nonnulls(image_data_url, image_url) = 1);

CREATE OR REPLACE FUNCTION public.set_club_picture(target_club uuid, picture text) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE stamp timestamptz;
BEGIN
 IF target_club IS NULL OR NOT (target_club = ANY (my_club_ids(ARRAY['admin', 'owner']))) THEN
  RAISE EXCEPTION 'club_admin_required' USING ERRCODE = '42501';
 END IF;
 IF NOT consume_request_limit('notes') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 IF picture IS NULL THEN
  DELETE FROM club_pictures WHERE club_id = target_club;
  stamp := NULL;
 ELSE
  INSERT INTO club_pictures AS p (club_id, image_data_url, image_url, updated_by, updated_at)
  VALUES (target_club, picture, NULL, auth.uid(), clock_timestamp())
  ON CONFLICT (club_id) DO UPDATE
    SET image_data_url = EXCLUDED.image_data_url, image_url = NULL, updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at
  RETURNING p.updated_at INTO stamp;
 END IF;
 PERFORM set_config('clube.picture_write', 'on', true);
 UPDATE club_settings SET picture_updated_at = stamp WHERE club_id = target_club;
 PERFORM set_config('clube.picture_write', '', true);
 RETURN stamp;
END $$;

CREATE OR REPLACE FUNCTION public.set_club_picture_url(target_club uuid, picture_url text) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE stamp timestamptz;
BEGIN
 IF target_club IS NULL OR NOT (target_club = ANY (my_club_ids(ARRAY['admin', 'owner']))) THEN
  RAISE EXCEPTION 'club_admin_required' USING ERRCODE = '42501';
 END IF;
 IF NOT consume_request_limit('notes') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 INSERT INTO club_pictures AS p (club_id, image_data_url, image_url, updated_by, updated_at)
 VALUES (target_club, NULL, picture_url, auth.uid(), clock_timestamp())
 ON CONFLICT (club_id) DO UPDATE
   SET image_data_url = NULL, image_url = EXCLUDED.image_url, updated_by = EXCLUDED.updated_by,
       updated_at = EXCLUDED.updated_at
 RETURNING p.updated_at INTO stamp;
 PERFORM set_config('clube.picture_write', 'on', true);
 UPDATE club_settings SET picture_updated_at = stamp WHERE club_id = target_club;
 PERFORM set_config('clube.picture_write', '', true);
 RETURN stamp;
END $$;

REVOKE ALL ON FUNCTION public.set_club_picture(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_picture(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_club_picture_url(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_picture_url(uuid, text) TO authenticated, service_role;

COMMIT;

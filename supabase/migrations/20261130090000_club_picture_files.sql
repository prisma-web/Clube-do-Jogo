-- Club pictures as files in the public media bucket (Cloudflare R2), next to the phase 4 data URLs.
--
-- 1. club_pictures.image_url: the picture's public URL, written by /api/clubs/<id>/picture after it
--    stored the file under clubs/<club-id>/<sha256>.<ext>. image_data_url becomes nullable; exactly
--    one of the two is set (club_pictures_one_image). Named limit (23514):
--    club_pictures_image_url_valid (https, at most 2048 characters, the club's own content-addressed
--    key, so a URL can only name a file stored for this club).
-- 2. set_club_picture_url(club, url): the file twin of set_club_picture, same rules (admins and
--    owners, the notes rate limit, the picture stamp). set_club_picture (data URL or NULL) is
--    replaced with the same signature and behavior, and also clears image_url.
--
-- Additive and idempotent: a nullable column, a relaxed NOT NULL, two CHECKs every current row
-- already passes (all rows hold a data URL and no URL), functions created or replaced. No data is
-- changed. Readers select image_url with image_data_url (club-art.tsx): apply before the web.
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

-- Same as 20261129010000, plus image_url = NULL when a data URL replaces a file.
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

-- Sets the club's picture to a stored file; returns the new picture_updated_at. Removing stays
-- set_club_picture(club, NULL). Errors: club_admin_required (42501), rate_limited (P0001),
-- club_pictures_image_url_valid (23514).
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

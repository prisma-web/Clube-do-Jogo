BEGIN;

ALTER TABLE public.club_pictures ADD COLUMN IF NOT EXISTS crop jsonb;
ALTER TABLE public.club_pictures DROP CONSTRAINT IF EXISTS club_pictures_crop_valid;
ALTER TABLE public.club_pictures ADD CONSTRAINT club_pictures_crop_valid CHECK (
  crop IS NULL OR (
    jsonb_typeof(crop) = 'object'
    AND crop ?& ARRAY['x', 'y', 'zoom']
    AND (crop->>'x')::numeric BETWEEN 0 AND 100
    AND (crop->>'y')::numeric BETWEEN 0 AND 100
    AND (crop->>'zoom')::numeric BETWEEN 1 AND 2.5
  )
);

CREATE OR REPLACE FUNCTION public.reset_club_picture_crop() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.image_url IS DISTINCT FROM OLD.image_url OR NEW.image_data_url IS DISTINCT FROM OLD.image_data_url THEN
  NEW.crop := NULL;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS club_pictures_reset_crop ON public.club_pictures;
CREATE TRIGGER club_pictures_reset_crop BEFORE UPDATE ON public.club_pictures
  FOR EACH ROW EXECUTE FUNCTION public.reset_club_picture_crop();

CREATE OR REPLACE FUNCTION public.set_club_picture_crop(target_club uuid, picture_crop jsonb) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE stamp timestamptz;
BEGIN
 IF target_club IS NULL OR NOT (target_club = ANY (my_club_ids(ARRAY['admin', 'owner']))) THEN
  RAISE EXCEPTION 'club_admin_required' USING ERRCODE = '42501';
 END IF;
 IF NOT consume_request_limit('notes') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 UPDATE club_pictures SET crop = picture_crop, updated_by = auth.uid(), updated_at = clock_timestamp()
 WHERE club_id = target_club RETURNING updated_at INTO stamp;
 IF stamp IS NULL THEN
  RAISE EXCEPTION 'club_picture_missing' USING ERRCODE = 'P0002';
 END IF;
 PERFORM set_config('clube.picture_write', 'on', true);
 UPDATE club_settings SET picture_updated_at = stamp WHERE club_id = target_club;
 PERFORM set_config('clube.picture_write', '', true);
 RETURN stamp;
END $$;

REVOKE ALL ON FUNCTION public.reset_club_picture_crop() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_club_picture_crop(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_picture_crop(uuid, jsonb) TO authenticated, service_role;

COMMIT;

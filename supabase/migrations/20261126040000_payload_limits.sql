-- Bounded user-controlled payloads (security audit: "Unbounded user-controlled payloads").
--
-- Production has live data, so every CHECK is added NOT VALID (enforced for new and updated
-- rows only, no table scan, no lock on reads). The final block validates each constraint
-- inside its own subtransaction: when existing rows already comply the constraint becomes
-- VALID; when they do not, the migration keeps it NOT VALID and prints a NOTICE with the
-- constraint name, so nothing is rewritten or deleted. Limits are deliberately generous.
--
-- Error contract (PostgREST returns `message` and `hint`; ERRCODE P0001 -> HTTP 400):
--   note_image_invalid         image is not a PNG/JPEG/WebP/GIF base64 data URL
--   note_image_too_large       image data URL above 1 500 000 characters (~1.1 MB image)
--   note_image_quota_exceeded  the account's note images would exceed 50 MB in total
--   platform_limit_reached     more than 100 consoles on one account
BEGIN;

-- Profiles: name, bio and avatar URL size; avatar must be an https (or protocol-relative) URL.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_name_length;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_name_length
  CHECK (name IS NULL OR char_length(name) <= 100) NOT VALID;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_bio_length;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_bio_length
  CHECK (bio IS NULL OR char_length(bio) <= 1000) NOT VALID;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_avatar_url_valid;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_avatar_url_valid
  CHECK (avatar_url IS NULL OR (char_length(avatar_url) <= 2048 AND avatar_url ~ '^(https:)?//[^[:space:]]+$')) NOT VALID;

-- Consoles: field sizes and URL shape.
ALTER TABLE public.user_platforms DROP CONSTRAINT IF EXISTS user_platforms_fields_valid;
ALTER TABLE public.user_platforms ADD CONSTRAINT user_platforms_fields_valid CHECK (
  igdb_platform_id > 0
  AND char_length(name) BETWEEN 1 AND 120
  AND (abbreviation IS NULL OR char_length(abbreviation) <= 40)
  AND (logo_url IS NULL OR (char_length(logo_url) <= 2048 AND logo_url ~ '^(https:)?//[^[:space:]]+$'))
) NOT VALID;

-- Detailed rating: a small object of numeric (or null) criteria scores.
ALTER TABLE public.game_progress DROP CONSTRAINT IF EXISTS game_progress_rating_details_shape;
ALTER TABLE public.game_progress ADD CONSTRAINT game_progress_rating_details_shape CHECK (
  rating_details IS NULL OR (
    jsonb_typeof(rating_details) = 'object'
    AND octet_length(rating_details::text) <= 1024
    AND NOT jsonb_path_exists(rating_details, '$.* ? (@.type() != "number" && @.type() != "null")')
  )
) NOT VALID;

-- Consoles per account. The advisory lock serialises concurrent inserts of one account.
CREATE OR REPLACE FUNCTION public.guard_user_platform_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('user_platforms:' || NEW.user_id::text, 0));
 IF NOT EXISTS (SELECT 1 FROM user_platforms WHERE user_id = NEW.user_id AND igdb_platform_id = NEW.igdb_platform_id)
    AND (SELECT count(*) FROM user_platforms WHERE user_id = NEW.user_id) >= 100 THEN
  RAISE EXCEPTION 'platform_limit_reached' USING ERRCODE = 'P0001', HINT = 'Limite de 100 consoles por conta.';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_user_platform_count ON public.user_platforms;
CREATE TRIGGER guard_user_platform_count BEFORE INSERT ON public.user_platforms
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_platform_count();

-- Note images (base64 in the row). Checked only when the image changes, so editing the text
-- of an older note that carries a larger image keeps working. Medium term these images
-- should move to Supabase Storage with only the object path in the row.
CREATE OR REPLACE FUNCTION public.guard_personal_payload() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE used bigint;
BEGIN
 IF TG_TABLE_NAME = 'game_notes' THEN
  IF (TG_OP = 'INSERT' OR NEW.image_data_url IS DISTINCT FROM OLD.image_data_url) AND NEW.image_data_url IS NOT NULL THEN
   IF NEW.image_data_url !~ '^data:image/(png|jpeg|webp|gif);base64,' THEN
    RAISE EXCEPTION 'note_image_invalid' USING ERRCODE = 'P0001', HINT = 'Use uma imagem PNG, JPEG, WebP ou GIF.';
   END IF;
   IF octet_length(NEW.image_data_url) > 1500000 THEN
    RAISE EXCEPTION 'note_image_too_large' USING ERRCODE = 'P0001', HINT = 'Use uma imagem de até 1 MB.';
   END IF;
   SELECT coalesce(sum(octet_length(image_data_url)), 0) INTO used
   FROM game_notes WHERE user_id = NEW.user_id AND id <> NEW.id AND image_data_url IS NOT NULL;
   IF used + octet_length(NEW.image_data_url) > 50000000 THEN
    RAISE EXCEPTION 'note_image_quota_exceeded' USING ERRCODE = 'P0001', HINT = 'Suas anotações já usam o limite de 50 MB em imagens.';
   END IF;
  END IF;
 ELSIF TG_TABLE_NAME = 'push_subscriptions' THEN
  IF length(NEW.endpoint) > 2048 OR length(NEW.p256dh) > 256 OR length(NEW.auth) > 256 THEN
   RAISE EXCEPTION 'Invalid push subscription';
  END IF;
 END IF;
 IF auth.uid() IS NOT NULL AND NOT consume_request_limit(CASE WHEN TG_TABLE_NAME = 'game_notes' THEN 'notes' ELSE 'push-record' END) THEN
  RAISE EXCEPTION 'Too many changes; try again later';
 END IF;
 RETURN NEW;
END $$;

-- Signup metadata is attacker-chosen: keep the profile within the same limits.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE avatar text := nullif(btrim(new.raw_user_meta_data->>'avatar_url'), '');
BEGIN
 IF avatar IS NOT NULL AND (char_length(avatar) > 2048 OR avatar !~ '^(https:)?//[^[:space:]]+$') THEN
  avatar := NULL;
 END IF;
 INSERT INTO public.profiles (id, name, email, avatar_url)
 VALUES (
  new.id,
  left(COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Membro'), 100),
  new.email,
  avatar
 );
 RETURN NEW;
END $$;

-- The server owns profiles.updated_at; members have no UPDATE grant on that column.
CREATE OR REPLACE FUNCTION public.touch_profile_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 NEW.updated_at := now();
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS profiles_touch_updated_at ON public.profiles;
CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_profile_updated_at();

REVOKE ALL ON FUNCTION public.guard_user_platform_count() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_profile_updated_at() FROM PUBLIC, anon, authenticated;

-- Validate what existing data already satisfies; leave the rest NOT VALID with a notice.
DO $$
DECLARE item record;
BEGIN
 FOR item IN SELECT * FROM (VALUES
   ('profiles', 'profiles_name_length'),
   ('profiles', 'profiles_bio_length'),
   ('profiles', 'profiles_avatar_url_valid'),
   ('user_platforms', 'user_platforms_fields_valid'),
   ('game_progress', 'game_progress_rating_details_shape')) AS t(tbl, con)
 LOOP
  BEGIN
   EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', item.tbl, item.con);
  EXCEPTION WHEN check_violation THEN
   RAISE NOTICE 'constraint %.% left NOT VALID: existing rows violate it (new and updated rows are still checked)', item.tbl, item.con;
  END;
 END LOOP;
END $$;

COMMIT;

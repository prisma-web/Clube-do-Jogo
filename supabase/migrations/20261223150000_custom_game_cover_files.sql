BEGIN;

ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_custom_fields;
ALTER TABLE public.games ADD CONSTRAINT games_custom_fields CHECK (
  custom_club_id IS NULL OR (
    char_length(btrim(title)) BETWEEN 1 AND 120
    AND (release_year IS NULL OR release_year BETWEEN 1950 AND 2100)
    AND (description IS NULL OR char_length(description) <= 1000)
    AND cardinality(platforms) <= 4
    AND igdb_id IS NULL
    AND (image_url IS NULL
         OR (char_length(image_url) <= 200000
             AND image_url ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$')
         OR (char_length(image_url) <= 2048
             AND image_url ~ '^https://[^/?#[:space:]]+(/[^?#[:space:]]*)?/games/[0-9a-f-]{36}/[0-9a-f]{64}\.(webp|jpg|png)$'))));

CREATE OR REPLACE FUNCTION public.guard_custom_game_cover() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF TG_OP = 'UPDATE' AND NEW.image_url IS NOT DISTINCT FROM OLD.image_url THEN
  RETURN NEW;
 END IF;
 IF coalesce(current_setting('clube.custom_cover_link', true), '') <> 'on' THEN
  RAISE EXCEPTION 'custom_game_cover_invalid' USING ERRCODE = 'P0001';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_custom_game_cover() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_custom_game_cover ON public.games;
CREATE TRIGGER guard_custom_game_cover BEFORE INSERT OR UPDATE OF image_url ON public.games
  FOR EACH ROW WHEN (NEW.custom_club_id IS NOT NULL AND NEW.image_url LIKE 'https://%/games/%')
  EXECUTE FUNCTION public.guard_custom_game_cover();

CREATE OR REPLACE FUNCTION public.link_custom_game_cover(target_game uuid, inline_md5 text, cover_url text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE linked boolean;
BEGIN
 IF cover_url IS NULL OR char_length(cover_url) > 2048
    OR cover_url !~ ('^https://[^/?#[:space:]]+(/[^?#[:space:]]*)?/games/' || target_game || '/[0-9a-f]{64}\.(webp|jpg|png)$') THEN
  RAISE EXCEPTION 'custom_game_cover_invalid' USING ERRCODE = 'P0001';
 END IF;
 PERFORM set_config('clube.custom_game_write', 'on', true);
 PERFORM set_config('clube.custom_cover_link', 'on', true);
 UPDATE games g SET image_url = cover_url
 WHERE g.id = target_game AND g.custom_club_id IS NOT NULL AND g.image_url LIKE 'data:%' AND md5(g.image_url) = inline_md5;
 linked := FOUND;
 PERFORM set_config('clube.custom_cover_link', '', true);
 PERFORM set_config('clube.custom_game_write', '', true);
 RETURN linked;
END $$;
REVOKE ALL ON FUNCTION public.link_custom_game_cover(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_custom_game_cover(uuid, text, text) TO service_role;

COMMIT;

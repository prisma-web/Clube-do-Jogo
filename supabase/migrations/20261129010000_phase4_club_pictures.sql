-- Phase 4: the club's picture and placeholder art, and the cards of the clubs page.
--
-- 1. club_settings.art: the placeholder art an admin picked (an index into the app's art set,
--    apps/web/src/lib/club-art.ts). NULL = chosen automatically from the club id. Named limit
--    (23514): club_settings_art_range. Admins write it through the existing settings_update policy.
-- 2. club_pictures: the photo an admin uploaded, one row per club, stored like note images (a
--    re-encoded image data URL, no Storage bucket). Members read it (RLS); nobody writes it directly:
--    set_club_picture(club, data_url | NULL) is the only write path (admins and owners). Named limit
--    (23514): club_pictures_image_valid (PNG/JPEG/WebP data URL, at most 600 000 characters).
-- 3. club_settings.picture_updated_at: when the picture last changed (NULL = no picture). The club
--    list reads it with the settings, so the app knows whether to fetch the picture and can use it
--    as a cache key. Only set_club_picture changes it (a trigger keeps the old value otherwise).
-- 4. my_club_cards(): one entry per club of the caller for the clubs page: member count, a few
--    member profiles, the active cycle's game and how many members are playing / finished it.
--    SECURITY INVOKER: every row it reads passes the caller's own RLS, so the counts match what the
--    club page shows.
--
-- Additive and idempotent: nullable columns, a new table, functions and a trigger created or
-- replaced. No backfill; existing clubs get their art from their id.
BEGIN;

ALTER TABLE public.club_settings ADD COLUMN IF NOT EXISTS art smallint;
ALTER TABLE public.club_settings DROP CONSTRAINT IF EXISTS club_settings_art_range;
ALTER TABLE public.club_settings ADD CONSTRAINT club_settings_art_range CHECK (art IS NULL OR art BETWEEN 0 AND 31);
ALTER TABLE public.club_settings ADD COLUMN IF NOT EXISTS picture_updated_at timestamptz;

CREATE TABLE IF NOT EXISTS public.club_pictures (
 club_id uuid PRIMARY KEY REFERENCES public.clubs(id),
 image_data_url text NOT NULL,
 updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.club_pictures DROP CONSTRAINT IF EXISTS club_pictures_image_valid;
ALTER TABLE public.club_pictures ADD CONSTRAINT club_pictures_image_valid CHECK (
  char_length(image_data_url) <= 600000
  AND image_data_url ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$');

ALTER TABLE public.club_pictures ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS session_assurance ON public.club_pictures;
CREATE POLICY session_assurance ON public.club_pictures AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));
DROP POLICY IF EXISTS club_read ON public.club_pictures;
CREATE POLICY club_read ON public.club_pictures FOR SELECT TO authenticated
  USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
REVOKE ALL ON public.club_pictures FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.club_pictures TO authenticated;
GRANT ALL ON public.club_pictures TO service_role;

-- picture_updated_at follows club_pictures: a direct settings update keeps the stored value.
CREATE OR REPLACE FUNCTION public.keep_club_picture_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.picture_updated_at IS DISTINCT FROM OLD.picture_updated_at
    AND coalesce(current_setting('clube.picture_write', true), '') <> 'on' THEN
  NEW.picture_updated_at := OLD.picture_updated_at;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS club_settings_picture_stamp ON public.club_settings;
CREATE TRIGGER club_settings_picture_stamp BEFORE UPDATE ON public.club_settings
  FOR EACH ROW EXECUTE FUNCTION public.keep_club_picture_stamp();

-- Sets (data URL) or removes (NULL) the club's picture; returns the new picture_updated_at.
-- Errors: club_admin_required (42501), rate_limited (P0001, the image budget of notes),
-- club_pictures_image_valid (23514).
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
  INSERT INTO club_pictures AS p (club_id, image_data_url, updated_by, updated_at)
  VALUES (target_club, picture, auth.uid(), clock_timestamp())
  ON CONFLICT (club_id) DO UPDATE
    SET image_data_url = EXCLUDED.image_data_url, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING p.updated_at INTO stamp;
 END IF;
 PERFORM set_config('clube.picture_write', 'on', true);
 UPDATE club_settings SET picture_updated_at = stamp WHERE club_id = target_club;
 PERFORM set_config('clube.picture_write', '', true);
 RETURN stamp;
END $$;

-- The clubs page: per club of the caller, what its card shows.
CREATE OR REPLACE FUNCTION public.my_club_cards() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH mine AS (
   SELECT c.id FROM clubs c WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
 ), members AS (
   SELECT m.club_id, m.user_id, m.joined_at FROM club_memberships m JOIN mine ON mine.id = m.club_id
   WHERE m.status = 'active'
 ), cycles AS (
   SELECT cc.club_id, cc.month, cc.ends_at, g.id AS game_id, g.title, g.image_url
   FROM club_cycles cc JOIN mine ON mine.id = cc.club_id LEFT JOIN games g ON g.id = cc.game_id
   WHERE cc.status = 'active'
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'club_id', mine.id,
   'members', (SELECT count(*) FROM members x WHERE x.club_id = mine.id),
   'people', (
     SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop)
                               ORDER BY (p.id = (SELECT auth.uid())), x.joined_at), '[]'::jsonb)
     FROM (SELECT * FROM members x WHERE x.club_id = mine.id ORDER BY (x.user_id = (SELECT auth.uid())), x.joined_at LIMIT 5) x
     JOIN profiles p ON p.id = x.user_id),
   'cycle', (
     SELECT jsonb_build_object('month', cy.month, 'ends_at', cy.ends_at, 'game',
              CASE WHEN cy.game_id IS NULL THEN NULL
                   ELSE jsonb_build_object('id', cy.game_id, 'title', cy.title, 'image_url', cy.image_url) END)
     FROM cycles cy WHERE cy.club_id = mine.id),
   'playing', (
     SELECT count(*) FROM cycles cy JOIN members x ON x.club_id = cy.club_id
     JOIN game_progress gp ON gp.user_id = x.user_id AND gp.game_id = cy.game_id
     WHERE cy.club_id = mine.id AND gp.status = 'started'),
   'finished', (
     SELECT count(*) FROM cycles cy JOIN members x ON x.club_id = cy.club_id
     JOIN game_progress gp ON gp.user_id = x.user_id AND gp.game_id = cy.game_id
     WHERE cy.club_id = mine.id AND gp.status = 'finished')
 )), '[]'::jsonb)
 FROM mine;
$$;

REVOKE ALL ON FUNCTION public.keep_club_picture_stamp() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_club_picture(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_picture(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.my_club_cards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_club_cards() TO authenticated, service_role;

COMMIT;

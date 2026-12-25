BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.game_lists ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS slug text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_slug_key ON public.profiles (slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS game_lists_slug_key ON public.game_lists (slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS games_slug_key ON public.games (slug) WHERE slug IS NOT NULL;

GRANT SELECT (slug) ON public.profiles TO authenticated;
GRANT SELECT (slug) ON public.games TO anon;

CREATE TABLE IF NOT EXISTS public.link_slug_history (
  kind text NOT NULL CHECK (kind IN ('jogo', 'perfil', 'lista')),
  slug text NOT NULL,
  target_id uuid NOT NULL,
  retired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, slug)
);
CREATE INDEX IF NOT EXISTS link_slug_history_target ON public.link_slug_history (target_id);
ALTER TABLE public.link_slug_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.link_slug_history FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.link_slugify(source text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
 plain text := regexp_replace(lower(regexp_replace(normalize(coalesce(source, ''), NFD), '[̀-ͯ]', '', 'g')), '[''’`]', '', 'g');
 cut text;
 boundary integer;
BEGIN
 plain := btrim(regexp_replace(plain, '[^a-z0-9]+', '-', 'g'), '-');
 IF char_length(plain) <= 60 THEN RETURN plain; END IF;
 cut := left(plain, 61);
 boundary := strpos(reverse(cut), '-');
 RETURN rtrim(CASE WHEN boundary > 0 AND boundary < 61 THEN left(cut, 61 - boundary) ELSE left(plain, 60) END, '-');
END $$;

CREATE OR REPLACE FUNCTION private.link_base(link_kind text, source text, target uuid) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT coalesce(nullif(public.link_slugify(source), ''), link_kind || '-' || left(replace(target::text, '-', ''), 8));
$$;

CREATE OR REPLACE FUNCTION private.link_history_kept(link_kind text, retired timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
 SELECT link_kind <> 'perfil' OR retired > now() - interval '30 days';
$$;

CREATE OR REPLACE FUNCTION private.link_slug_taken(link_kind text, wanted text, target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE link_kind
   WHEN 'jogo' THEN EXISTS (SELECT 1 FROM games g WHERE g.slug = wanted AND g.id <> target)
   WHEN 'perfil' THEN EXISTS (SELECT 1 FROM profiles p WHERE p.slug = wanted AND p.id <> target)
   WHEN 'lista' THEN EXISTS (SELECT 1 FROM game_lists l WHERE l.slug = wanted AND l.id <> target)
  END
  OR EXISTS (SELECT 1 FROM link_slug_history h WHERE h.kind = link_kind AND h.slug = wanted AND h.target_id <> target
    AND private.link_history_kept(h.kind, h.retired_at));
$$;

CREATE OR REPLACE FUNCTION private.pick_link_slug(link_kind text, base text, release_year integer, target uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
 numbered integer;
BEGIN
 IF coalesce(current_setting('clube.link_slug_backfill', true), '') <> 'on' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('link_slug:' || link_kind || ':' || base, 0));
 END IF;
 IF NOT private.link_slug_taken(link_kind, base, target) THEN
  RETURN base;
 END IF;
 IF coalesce(release_year, 0) > 0 AND NOT private.link_slug_taken(link_kind, base || '-' || release_year, target) THEN
  RETURN base || '-' || release_year;
 END IF;
 WITH used AS (
  SELECT substr(x.slug, char_length(base) + 2)::integer AS n
  FROM (
   SELECT g.slug FROM games g WHERE link_kind = 'jogo' AND g.slug LIKE base || '-%' AND g.id <> target
   UNION ALL SELECT p.slug FROM profiles p WHERE link_kind = 'perfil' AND p.slug LIKE base || '-%' AND p.id <> target
   UNION ALL SELECT l.slug FROM game_lists l WHERE link_kind = 'lista' AND l.slug LIKE base || '-%' AND l.id <> target
   UNION ALL SELECT h.slug FROM link_slug_history h WHERE h.kind = link_kind AND h.slug LIKE base || '-%' AND h.target_id <> target
     AND private.link_history_kept(h.kind, h.retired_at)
  ) x
  WHERE x.slug ~ ('^' || base || '-[0-9]{1,9}$')
 )
 SELECT min(c.n) INTO numbered
 FROM (SELECT 2 AS n UNION SELECT u.n + 1 FROM used u WHERE u.n >= 2) c
 WHERE NOT EXISTS (SELECT 1 FROM used u WHERE u.n = c.n);
 RETURN base || '-' || numbered;
END $$;

CREATE OR REPLACE FUNCTION private.link_source_base(link_kind text, source text, club uuid, target uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT private.link_base(link_kind, source, target)
  || CASE WHEN link_kind = 'jogo' THEN '--' || coalesce((SELECT c.slug FROM clubs c WHERE c.id = club), 'clube') ELSE '' END;
$$;

CREATE OR REPLACE FUNCTION private.assign_link_slug() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 link_kind text := TG_ARGV[0];
 kept text;
 base text;
 old_base text;
BEGIN
 IF link_kind = 'perfil' THEN
  IF coalesce(current_setting('clube.account_deletion', true), '') <> '' OR to_jsonb(NEW)->>'deleted_at' IS NOT NULL THEN
   NEW.slug := NULL;
   RETURN NEW;
  END IF;
  base := private.link_source_base(link_kind, NEW.name, NULL, NEW.id);
  IF TG_OP = 'UPDATE' THEN old_base := private.link_source_base(link_kind, OLD.name, NULL, OLD.id); END IF;
 ELSIF link_kind = 'jogo' THEN
  IF NEW.custom_club_id IS NULL THEN
   RETURN NEW;
  END IF;
  base := private.link_source_base(link_kind, NEW.title, NEW.custom_club_id, NEW.id);
  IF TG_OP = 'UPDATE' THEN old_base := private.link_source_base(link_kind, OLD.title, OLD.custom_club_id, OLD.id); END IF;
 ELSE
  base := private.link_source_base(link_kind, NEW.title, NULL, NEW.id);
  IF TG_OP = 'UPDATE' THEN old_base := private.link_source_base(link_kind, OLD.title, NULL, OLD.id); END IF;
 END IF;
 IF TG_OP = 'UPDATE' THEN
  kept := OLD.slug;
 END IF;
 IF kept IS NOT NULL AND (kept = base OR (old_base = base AND kept ~ ('^' || base || '-[0-9]+$')
     AND private.link_slug_taken(link_kind, base, NEW.id))) THEN
  NEW.slug := kept;
 ELSE
  NEW.slug := private.pick_link_slug(link_kind, base, NULL, NEW.id);
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION private.keep_link_slug_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 link_kind text := TG_ARGV[0];
BEGIN
 IF TG_OP = 'DELETE' THEN
  DELETE FROM link_slug_history h WHERE h.kind = link_kind AND h.target_id = OLD.id;
  RETURN OLD;
 END IF;
 IF NEW.slug IS NULL THEN
  DELETE FROM link_slug_history h WHERE h.kind = link_kind AND h.target_id = NEW.id;
  RETURN NEW;
 END IF;
 DELETE FROM link_slug_history h WHERE h.kind = link_kind AND h.slug = NEW.slug
  AND (h.target_id = NEW.id OR NOT private.link_history_kept(h.kind, h.retired_at));
 IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL AND OLD.slug <> NEW.slug THEN
  INSERT INTO link_slug_history AS h (kind, slug, target_id) VALUES (link_kind, OLD.slug, NEW.id)
  ON CONFLICT (kind, slug) DO UPDATE SET target_id = EXCLUDED.target_id, retired_at = now();
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER set_link_slug BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.assign_link_slug('perfil');
CREATE OR REPLACE TRIGGER set_link_slug BEFORE INSERT OR UPDATE ON public.game_lists
  FOR EACH ROW EXECUTE FUNCTION private.assign_link_slug('lista');
CREATE OR REPLACE TRIGGER set_link_slug BEFORE INSERT OR UPDATE ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.assign_link_slug('jogo');
CREATE OR REPLACE TRIGGER track_link_slug AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.keep_link_slug_history('perfil');
CREATE OR REPLACE TRIGGER track_link_slug AFTER INSERT OR UPDATE OR DELETE ON public.game_lists
  FOR EACH ROW EXECUTE FUNCTION private.keep_link_slug_history('lista');
CREATE OR REPLACE TRIGGER track_link_slug AFTER INSERT OR UPDATE OR DELETE ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.keep_link_slug_history('jogo');

CREATE OR REPLACE FUNCTION public.resolve_link(link_kind text, segment text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
 wanted text := lower(btrim(coalesce(segment, '')));
 viewer uuid := auth.uid();
 found uuid;
 shown jsonb;
BEGIN
 IF viewer IS NOT NULL AND NOT session_assured() THEN
  RETURN NULL;
 END IF;
 IF wanted ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  found := wanted::uuid;
 ELSIF wanted ~ '^[a-z0-9][a-z0-9-]{0,198}[a-z0-9]$|^[a-z0-9]$' THEN
  found := CASE link_kind
   WHEN 'jogo' THEN (SELECT g.id FROM games g WHERE g.slug = wanted)
   WHEN 'perfil' THEN (SELECT p.id FROM profiles p WHERE p.slug = wanted)
   WHEN 'lista' THEN (SELECT l.id FROM game_lists l WHERE l.slug = wanted)
  END;
  found := coalesce(found, (SELECT h.target_id FROM link_slug_history h
   WHERE h.kind = link_kind AND h.slug = wanted AND private.link_history_kept(h.kind, h.retired_at)));
 END IF;
 IF found IS NULL THEN
  RETURN NULL;
 END IF;
 IF link_kind = 'jogo' THEN
  SELECT jsonb_build_object('id', g.id, 'slug', g.slug) INTO shown FROM games g
  WHERE g.id = found AND (g.custom_club_id IS NULL OR (viewer IS NOT NULL
    AND (g.custom_club_id = ANY (my_club_ids()) OR private.custom_game_history(g.id, viewer))));
 ELSIF link_kind = 'perfil' THEN
  SELECT jsonb_build_object('id', p.id, 'slug', p.slug) INTO shown FROM profiles p
  WHERE p.id = found AND to_jsonb(p)->>'deleted_at' IS NULL AND NOT (p.id = ANY (private.blocked_pair_ids()));
 ELSIF link_kind = 'lista' THEN
  SELECT jsonb_build_object('id', l.id, 'slug', l.slug) INTO shown FROM game_lists l
  WHERE l.id = found AND NOT (l.owner_id = ANY (private.hidden_profile_ids()))
   AND (l.visibility = 'public' OR (viewer IS NOT NULL AND (l.owner_id = viewer
     OR (l.visibility = 'followers' AND l.owner_id = ANY (my_followee_ids())))));
 END IF;
 RETURN shown;
END $$;

REVOKE ALL ON FUNCTION public.link_slugify(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_slugify(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.link_base(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.link_history_kept(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.link_slug_taken(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.pick_link_slug(text, text, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.link_source_base(text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.assign_link_slug() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.keep_link_slug_history() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_link(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_link(text, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.public_profile(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop, 'bio', p.bio,
   'can_view', shown.id IS NOT NULL, 'created_at', shown.created_at, 'slug', shown.slug,
   'backdrop_game_ids', shown.backdrop_game_ids, 'backdrop_tone', shown.backdrop_tone,
   'backdrop_framing', shown.backdrop_framing, 'backdrop_intensity', shown.backdrop_intensity,
   'backdrop_cuts', shown.backdrop_cuts, 'favorite_genres', shown.favorite_genres,
   'profile_themes', s.profile_themes, 'profile_theme', CASE WHEN s.profile_themes THEN shown.profile_theme END)
   || private.follow_door(p.id)
 FROM profiles p CROSS JOIN platform_settings s
 LEFT JOIN profiles shown ON shown.id = p.id AND can_view_profile(p.id)
 WHERE p.id = target_user;
$$;

LOCK TABLE public.profiles, public.game_lists, public.games IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
 touch_paused boolean := EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.profiles'::regclass
  AND t.tgname = 'profiles_touch_updated_at' AND t.tgenabled = 'O');
 guard_paused boolean := EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.game_lists'::regclass
  AND t.tgname = 'guard_diary_write' AND t.tgenabled = 'O');
 item record;
BEGIN
 IF touch_paused THEN ALTER TABLE public.profiles DISABLE TRIGGER profiles_touch_updated_at; END IF;
 IF guard_paused THEN ALTER TABLE public.game_lists DISABLE TRIGGER guard_diary_write; END IF;
 PERFORM set_config('clube.link_slug_backfill', 'on', true);
 PERFORM set_config('clube.custom_game_write', 'on', true);
 FOR item IN SELECT p.id FROM profiles p WHERE p.slug IS NULL AND to_jsonb(p)->>'deleted_at' IS NULL ORDER BY p.created_at NULLS LAST, p.id LOOP
  UPDATE profiles SET slug = NULL WHERE id = item.id;
 END LOOP;
 FOR item IN SELECT l.id FROM game_lists l WHERE l.slug IS NULL ORDER BY l.created_at, l.id LOOP
  UPDATE game_lists SET slug = NULL WHERE id = item.id;
 END LOOP;
 FOR item IN SELECT g.id FROM games g WHERE g.slug IS NULL AND g.custom_club_id IS NOT NULL ORDER BY g.created_at NULLS LAST, g.id LOOP
  UPDATE games SET slug = NULL WHERE id = item.id;
 END LOOP;
 PERFORM set_config('clube.link_slug_backfill', '', true);
 PERFORM set_config('clube.custom_game_write', '', true);
 IF touch_paused THEN ALTER TABLE public.profiles ENABLE TRIGGER profiles_touch_updated_at; END IF;
 IF guard_paused THEN ALTER TABLE public.game_lists ENABLE TRIGGER guard_diary_write; END IF;
END $$;

COMMIT;

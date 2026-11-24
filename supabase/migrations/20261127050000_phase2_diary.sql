-- Phase 2 personal diary (docs/product-direction.md §6, §9): logs, per-game status, ordered
-- favorites, lists and one-way follows, in the Letterboxd manner.
--
-- Visibility of a log or a list: 'public' (any signed-in person), 'followers' (people who
-- follow the author) or 'private' (the author). The column default is 'private', so a row
-- written without a choice is never exposed; account_preferences.diary_visibility ('followers'
-- by default) is the choice the UI preselects. Following needs no approval, so an author
-- controls a follower by blocking them: a block removes the follow in both directions, prevents
-- a new one, and hides each side's logs and lists from the other.
--
-- game_statuses (one status per person and game) follows the existing library rule: the owner,
-- and club co-members when the owner opted into 'club_members' (readable_library_user_ids()).
-- Backfill, repeatable (ON CONFLICT DO NOTHING, first source wins): finished progress and
-- completed_games -> 'finished', started progress -> 'playing', backlogs -> 'want'.
-- The legacy tables stay the source the current clients use, so triggers keep both in step:
--   backlogs insert/delete            -> status 'want' created / removed
--   completed_games insert            -> 'finished'
--   game_progress started / finished  -> 'playing' / 'finished'  ("o progresso alimenta o status")
--   a status set to 'want' in the diary creates the backlog row; leaving 'want' in the diary
--   removes it. Changes that came from the legacy tables never write back to them.
--
-- Profiles (reconciling 20261126050000_profile_privacy.sql): profiles_read_shared is untouched.
-- The additional policy profiles_read_social lets a person read the profile row (name, avatar,
-- bio; never the e-mail, which has no column grant) of people they follow, of their followers,
-- and of authors with at least one public log or list. Reaching a profile still requires
-- knowing its id, and follow_user only accepts a target the caller can already see, so the
-- table cannot be enumerated by following.
--
-- Stable errors (ERRCODE P0001): log_date_future, favorites_limit (more than 4), game_not_found,
-- list_limit_reached (100 lists), list_item_limit_reached (500 games in a list),
-- list_reorder_mismatch, follow_invalid (yourself), follow_not_allowed (profile not visible or
-- blocked), follow_limit_reached (1,000), rate_limited.
-- Named limits (23514): game_logs_rating_range, game_logs_review_limit, game_logs_platform_limit,
-- game_lists_title_limit, game_lists_description_limit, game_list_items_note_limit,
-- favorite_games_position_range.
BEGIN;

ALTER TABLE public.account_preferences ADD COLUMN IF NOT EXISTS diary_visibility text NOT NULL DEFAULT 'followers';
ALTER TABLE public.account_preferences DROP CONSTRAINT IF EXISTS account_preferences_diary_visibility_check;
ALTER TABLE public.account_preferences ADD CONSTRAINT account_preferences_diary_visibility_check
  CHECK (diary_visibility IN ('public', 'followers', 'private'));

CREATE TABLE IF NOT EXISTS public.user_follows (
 follower_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 followee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (follower_id, followee_id),
 CONSTRAINT user_follows_not_self CHECK (follower_id <> followee_id)
);
CREATE INDEX IF NOT EXISTS user_follows_followee ON public.user_follows (followee_id, follower_id);

CREATE TABLE IF NOT EXISTS public.game_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
 played_on date NOT NULL DEFAULT current_date,
 status_after text,
 rating smallint,
 liked boolean NOT NULL DEFAULT false,
 review text,
 spoiler boolean NOT NULL DEFAULT false,
 platform text,
 replay boolean NOT NULL DEFAULT false,
 visibility text NOT NULL DEFAULT 'private',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT game_logs_status_check CHECK (status_after IS NULL OR status_after IN ('want', 'playing', 'paused', 'finished', 'completed', 'abandoned')),
 CONSTRAINT game_logs_rating_range CHECK (rating IS NULL OR rating BETWEEN 1 AND 10),
 CONSTRAINT game_logs_review_limit CHECK (review IS NULL OR char_length(review) BETWEEN 1 AND 5000),
 CONSTRAINT game_logs_platform_limit CHECK (platform IS NULL OR char_length(platform) BETWEEN 1 AND 80),
 CONSTRAINT game_logs_visibility_check CHECK (visibility IN ('public', 'followers', 'private'))
);
-- Own diary; friends feed (author + recency); a game's public reviews; profile policy probe.
CREATE INDEX IF NOT EXISTS game_logs_diary ON public.game_logs (user_id, played_on DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS game_logs_feed ON public.game_logs (user_id, created_at DESC) WHERE visibility <> 'private';
CREATE INDEX IF NOT EXISTS game_logs_game_public ON public.game_logs (game_id, created_at DESC) WHERE visibility = 'public';
CREATE INDEX IF NOT EXISTS game_logs_public_author ON public.game_logs (user_id) WHERE visibility = 'public';

CREATE TABLE IF NOT EXISTS public.game_statuses (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
 status text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, game_id),
 CONSTRAINT game_statuses_status_check CHECK (status IN ('want', 'playing', 'paused', 'finished', 'completed', 'abandoned'))
);
CREATE INDEX IF NOT EXISTS game_statuses_shelf ON public.game_statuses (user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS game_statuses_game ON public.game_statuses (game_id);

ALTER TABLE public.favorite_games ADD COLUMN IF NOT EXISTS position smallint;
ALTER TABLE public.favorite_games DROP CONSTRAINT IF EXISTS favorite_games_position_range;
ALTER TABLE public.favorite_games ADD CONSTRAINT favorite_games_position_range CHECK (position IS NULL OR position BETWEEN 1 AND 4);
CREATE UNIQUE INDEX IF NOT EXISTS favorite_games_position_key ON public.favorite_games (user_id, position) WHERE position IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.game_lists (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 title text NOT NULL,
 description text,
 ranked boolean NOT NULL DEFAULT false,
 visibility text NOT NULL DEFAULT 'private',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT game_lists_title_limit CHECK (char_length(title) <= 120 AND char_length(btrim(title)) >= 1),
 CONSTRAINT game_lists_description_limit CHECK (description IS NULL OR char_length(description) <= 2000),
 CONSTRAINT game_lists_visibility_check CHECK (visibility IN ('public', 'followers', 'private'))
);
CREATE INDEX IF NOT EXISTS game_lists_owner ON public.game_lists (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS game_lists_feed ON public.game_lists (owner_id, created_at DESC) WHERE visibility <> 'private';
CREATE INDEX IF NOT EXISTS game_lists_public_author ON public.game_lists (owner_id) WHERE visibility = 'public';

CREATE TABLE IF NOT EXISTS public.game_list_items (
 list_id uuid NOT NULL REFERENCES public.game_lists(id) ON DELETE CASCADE,
 game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
 position integer NOT NULL,
 note text,
 added_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (list_id, game_id),
 CONSTRAINT game_list_items_position_key UNIQUE (list_id, position) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT game_list_items_position_check CHECK (position > 0),
 CONSTRAINT game_list_items_note_limit CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS game_list_items_game ON public.game_list_items (game_id);

-- ---------------------------------------------------------------- statement-level RLS helpers
-- People the caller follows, minus pairs with a block in either direction.
CREATE OR REPLACE FUNCTION public.my_followee_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(f.followee_id), '{}'::uuid[]) FROM user_follows f
 WHERE f.follower_id = auth.uid() AND session_assured()
   AND NOT EXISTS (SELECT 1 FROM user_blocks b
                   WHERE (b.user_id = f.follower_id AND b.blocked_user_id = f.followee_id)
                      OR (b.user_id = f.followee_id AND b.blocked_user_id = f.follower_id));
$$;

-- Everyone the caller blocked or was blocked by. It names the people who blocked the caller,
-- which user_blocks never shows them, so it lives in a schema the API does not expose: RLS
-- policies and the functions below can call it, a client cannot (no /rpc/blocked_pair_ids).
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
CREATE OR REPLACE FUNCTION private.blocked_pair_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT x.id), '{}'::uuid[]) FROM (
  SELECT b.blocked_user_id AS id FROM user_blocks b WHERE b.user_id = auth.uid()
  UNION ALL
  SELECT b.user_id FROM user_blocks b WHERE b.blocked_user_id = auth.uid()) x;
$$;

-- People the caller follows plus the caller's followers, minus blocked pairs.
CREATE OR REPLACE FUNCTION public.social_profile_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT x.id), '{}'::uuid[]) FROM (
  SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = auth.uid()
  UNION ALL
  SELECT f.follower_id FROM user_follows f WHERE f.followee_id = auth.uid()) x
 WHERE session_assured() AND NOT (x.id = ANY (private.blocked_pair_ids()));
$$;

-- Whether the caller may see target's profile: self, a club co-member, a follow in either
-- direction, or an author with public content (blocked pairs excluded for the last two).
CREATE OR REPLACE FUNCTION public.can_view_profile(target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT session_assured() AND target_user IS NOT NULL AND (
  target_user = auth.uid()
  OR target_user = ANY (visible_profile_ids())
  OR (NOT (target_user = ANY (private.blocked_pair_ids())) AND (
       target_user = ANY (social_profile_ids())
       OR EXISTS (SELECT 1 FROM game_logs l WHERE l.user_id = target_user AND l.visibility = 'public')
       OR EXISTS (SELECT 1 FROM game_lists g WHERE g.owner_id = target_user AND g.visibility = 'public'))));
$$;

-- ---------------------------------------------------------------- RLS
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['user_follows', 'game_logs', 'game_statuses', 'game_lists', 'game_list_items'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('DROP POLICY IF EXISTS session_assurance ON public.%I', t);
  EXECUTE format('CREATE POLICY session_assurance ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()))', t);
  EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
 END LOOP;
END $$;

DROP POLICY IF EXISTS follows_read ON public.user_follows;
CREATE POLICY follows_read ON public.user_follows FOR SELECT TO authenticated
  USING (follower_id = (SELECT auth.uid()) OR followee_id = (SELECT auth.uid()));
GRANT SELECT ON public.user_follows TO authenticated;

DROP POLICY IF EXISTS logs_read ON public.game_logs;
CREATE POLICY logs_read ON public.game_logs FOR SELECT TO authenticated USING (
  user_id = (SELECT auth.uid())
  OR (NOT (user_id = ANY ((SELECT private.blocked_pair_ids())::uuid[]))
      AND (visibility = 'public'
        OR (visibility = 'followers' AND user_id = ANY ((SELECT public.my_followee_ids())::uuid[])))));
DROP POLICY IF EXISTS logs_insert ON public.game_logs;
CREATE POLICY logs_insert ON public.game_logs FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS logs_update ON public.game_logs;
CREATE POLICY logs_update ON public.game_logs FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS logs_delete ON public.game_logs;
CREATE POLICY logs_delete ON public.game_logs FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, DELETE ON public.game_logs TO authenticated;
GRANT UPDATE (played_on, status_after, rating, liked, review, spoiler, platform, replay, visibility) ON public.game_logs TO authenticated;

DROP POLICY IF EXISTS statuses_read ON public.game_statuses;
CREATE POLICY statuses_read ON public.game_statuses FOR SELECT TO authenticated USING (
  user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT public.readable_library_user_ids())::uuid[]));
DROP POLICY IF EXISTS statuses_insert ON public.game_statuses;
CREATE POLICY statuses_insert ON public.game_statuses FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS statuses_update ON public.game_statuses;
CREATE POLICY statuses_update ON public.game_statuses FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS statuses_delete ON public.game_statuses;
CREATE POLICY statuses_delete ON public.game_statuses FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, DELETE ON public.game_statuses TO authenticated;
-- user_id/game_id are listed because a PostgREST upsert sets every column it receives; the
-- guard trigger refuses any change to them.
GRANT UPDATE (user_id, game_id, status) ON public.game_statuses TO authenticated;

DROP POLICY IF EXISTS lists_read ON public.game_lists;
CREATE POLICY lists_read ON public.game_lists FOR SELECT TO authenticated USING (
  owner_id = (SELECT auth.uid())
  OR (NOT (owner_id = ANY ((SELECT private.blocked_pair_ids())::uuid[]))
      AND (visibility = 'public'
        OR (visibility = 'followers' AND owner_id = ANY ((SELECT public.my_followee_ids())::uuid[])))));
DROP POLICY IF EXISTS lists_insert ON public.game_lists;
CREATE POLICY lists_insert ON public.game_lists FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS lists_update ON public.game_lists;
CREATE POLICY lists_update ON public.game_lists FOR UPDATE TO authenticated
  USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS lists_delete ON public.game_lists;
CREATE POLICY lists_delete ON public.game_lists FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, DELETE ON public.game_lists TO authenticated;
GRANT UPDATE (title, description, ranked, visibility) ON public.game_lists TO authenticated;

-- Items follow their list: the sub-select runs under the reader's RLS on game_lists.
DROP POLICY IF EXISTS list_items_read ON public.game_list_items;
CREATE POLICY list_items_read ON public.game_list_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.game_lists l WHERE l.id = game_list_items.list_id));
DROP POLICY IF EXISTS list_items_insert ON public.game_list_items;
CREATE POLICY list_items_insert ON public.game_list_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.game_lists l WHERE l.id = game_list_items.list_id AND l.owner_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS list_items_update ON public.game_list_items;
CREATE POLICY list_items_update ON public.game_list_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.game_lists l WHERE l.id = game_list_items.list_id AND l.owner_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.game_lists l WHERE l.id = game_list_items.list_id AND l.owner_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS list_items_delete ON public.game_list_items;
CREATE POLICY list_items_delete ON public.game_list_items FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.game_lists l WHERE l.id = game_list_items.list_id AND l.owner_id = (SELECT auth.uid())));
GRANT SELECT, INSERT, DELETE ON public.game_list_items TO authenticated;
GRANT UPDATE (note) ON public.game_list_items TO authenticated;

DROP POLICY IF EXISTS profiles_read_social ON public.profiles;
CREATE POLICY profiles_read_social ON public.profiles FOR SELECT TO authenticated USING (
  id = ANY ((SELECT public.social_profile_ids())::uuid[])
  OR (NOT (id = ANY ((SELECT private.blocked_pair_ids())::uuid[]))
      AND (EXISTS (SELECT 1 FROM public.game_logs l WHERE l.user_id = profiles.id AND l.visibility = 'public')
        OR EXISTS (SELECT 1 FROM public.game_lists g WHERE g.owner_id = profiles.id AND g.visibility = 'public'))));

-- ---------------------------------------------------------------- guards and bookkeeping
CREATE OR REPLACE FUNCTION public.guard_diary_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 -- Only the person's own statement counts; rows written by other triggers (status sync) do not,
 -- so the legacy library keeps its own limits.
 IF auth.uid() IS NOT NULL AND pg_trigger_depth() = 1 AND NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 IF TG_TABLE_NAME = 'game_logs' THEN
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.game_id <> OLD.game_id) THEN
   RAISE EXCEPTION 'Record identity is immutable';
  END IF;
  IF NEW.played_on > (now() AT TIME ZONE 'UTC')::date + 1 THEN
   RAISE EXCEPTION 'log_date_future' USING ERRCODE = 'P0001', HINT = 'A data do registro não pode estar no futuro.';
  END IF;
  NEW.review = nullif(btrim(NEW.review), '');
  NEW.platform = nullif(btrim(NEW.platform), '');
  NEW.updated_at = now();
 ELSIF TG_TABLE_NAME = 'game_lists' THEN
  IF TG_OP = 'INSERT' THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('game_lists:' || NEW.owner_id::text, 0));
   IF (SELECT count(*) FROM game_lists l WHERE l.owner_id = NEW.owner_id) >= 100 THEN
    RAISE EXCEPTION 'list_limit_reached' USING ERRCODE = 'P0001', HINT = 'Limite de 100 listas por conta.';
   END IF;
  ELSIF NEW.owner_id <> OLD.owner_id THEN
   RAISE EXCEPTION 'Record identity is immutable';
  END IF;
  NEW.description = nullif(btrim(NEW.description), '');
  NEW.updated_at = now();
 ELSIF TG_TABLE_NAME = 'game_statuses' THEN
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.game_id <> OLD.game_id) THEN
   RAISE EXCEPTION 'Record identity is immutable';
  END IF;
  NEW.updated_at = now();
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_diary_write ON public.game_logs;
CREATE TRIGGER guard_diary_write BEFORE INSERT OR UPDATE ON public.game_logs FOR EACH ROW EXECUTE FUNCTION public.guard_diary_write();
DROP TRIGGER IF EXISTS guard_diary_write ON public.game_lists;
CREATE TRIGGER guard_diary_write BEFORE INSERT OR UPDATE ON public.game_lists FOR EACH ROW EXECUTE FUNCTION public.guard_diary_write();
DROP TRIGGER IF EXISTS guard_diary_write ON public.game_statuses;
CREATE TRIGGER guard_diary_write BEFORE INSERT OR UPDATE ON public.game_statuses FOR EACH ROW EXECUTE FUNCTION public.guard_diary_write();

-- New items go to the end of the list unless a position is given; 500 games per list.
CREATE OR REPLACE FUNCTION public.place_game_list_item() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total integer; last integer;
BEGIN
 IF TG_OP = 'INSERT' THEN
  PERFORM 1 FROM game_lists l WHERE l.id = NEW.list_id FOR UPDATE;
  SELECT count(*), coalesce(max(i.position), 0) INTO total, last FROM game_list_items i WHERE i.list_id = NEW.list_id;
  IF total >= 500 THEN
   RAISE EXCEPTION 'list_item_limit_reached' USING ERRCODE = 'P0001', HINT = 'Uma lista aceita até 500 jogos.';
  END IF;
  NEW.position = coalesce(NEW.position, last + 1);
  NEW.note = nullif(btrim(NEW.note), '');
  RETURN NEW;
 END IF;
 IF TG_OP = 'UPDATE' THEN NEW.note = nullif(btrim(NEW.note), ''); RETURN NEW; END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS place_game_list_item ON public.game_list_items;
CREATE TRIGGER place_game_list_item BEFORE INSERT OR UPDATE ON public.game_list_items
  FOR EACH ROW EXECUTE FUNCTION public.place_game_list_item();

CREATE OR REPLACE FUNCTION public.touch_game_list() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 UPDATE game_lists l SET updated_at = now() WHERE l.id = coalesce(NEW.list_id, OLD.list_id);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS touch_game_list ON public.game_list_items;
CREATE TRIGGER touch_game_list AFTER INSERT OR UPDATE OR DELETE ON public.game_list_items
  FOR EACH ROW EXECUTE FUNCTION public.touch_game_list();

-- A block ends the follow in both directions.
CREATE OR REPLACE FUNCTION public.unfollow_on_block() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 DELETE FROM user_follows f
 WHERE (f.follower_id = NEW.user_id AND f.followee_id = NEW.blocked_user_id)
    OR (f.follower_id = NEW.blocked_user_id AND f.followee_id = NEW.user_id);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS unfollow_on_block ON public.user_blocks;
CREATE TRIGGER unfollow_on_block AFTER INSERT ON public.user_blocks FOR EACH ROW EXECUTE FUNCTION public.unfollow_on_block();

-- ---------------------------------------------------------------- status <-> legacy library
-- 'clube.sync_origin' (transaction-local) marks writes made by these triggers so the opposite
-- direction does not answer them.
CREATE OR REPLACE FUNCTION public.sync_status_from_library() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF current_setting('clube.sync_origin', true) = 'status' THEN RETURN NULL; END IF;
 PERFORM set_config('clube.sync_origin', 'library', true);
 IF TG_TABLE_NAME = 'backlogs' THEN
  IF TG_OP = 'INSERT' THEN
   INSERT INTO game_statuses (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, 'want')
   ON CONFLICT (user_id, game_id) DO NOTHING;
  ELSE
   DELETE FROM game_statuses s WHERE s.user_id = OLD.user_id AND s.game_id = OLD.game_id AND s.status = 'want';
  END IF;
 ELSIF TG_TABLE_NAME = 'completed_games' THEN
  INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, 'finished')
  ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'finished' WHERE s.status NOT IN ('finished', 'completed');
 ELSIF TG_TABLE_NAME = 'game_progress' THEN
  IF NEW.status = 'finished' THEN
   INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, 'finished')
   ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'finished' WHERE s.status NOT IN ('finished', 'completed');
  ELSIF NEW.status = 'started' THEN
   INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, 'playing')
   ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'playing' WHERE s.status IN ('want', 'paused');
  END IF;
 END IF;
 PERFORM set_config('clube.sync_origin', '', true);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_status_from_library ON public.backlogs;
CREATE TRIGGER sync_status_from_library AFTER INSERT OR DELETE ON public.backlogs
  FOR EACH ROW EXECUTE FUNCTION public.sync_status_from_library();
DROP TRIGGER IF EXISTS sync_status_from_library ON public.completed_games;
CREATE TRIGGER sync_status_from_library AFTER INSERT ON public.completed_games
  FOR EACH ROW EXECUTE FUNCTION public.sync_status_from_library();
DROP TRIGGER IF EXISTS sync_status_from_library ON public.game_progress;
CREATE TRIGGER sync_status_from_library AFTER INSERT OR UPDATE OF status ON public.game_progress
  FOR EACH ROW EXECUTE FUNCTION public.sync_status_from_library();

CREATE OR REPLACE FUNCTION public.sync_library_from_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF current_setting('clube.sync_origin', true) = 'library' THEN RETURN NULL; END IF;
 PERFORM set_config('clube.sync_origin', 'status', true);
 IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.status = 'want' THEN
  INSERT INTO backlogs (user_id, game_id) VALUES (NEW.user_id, NEW.game_id) ON CONFLICT (user_id, game_id) DO NOTHING;
 ELSIF (TG_OP = 'UPDATE' AND OLD.status = 'want') OR (TG_OP = 'DELETE' AND OLD.status = 'want') THEN
  DELETE FROM backlogs b WHERE b.user_id = OLD.user_id AND b.game_id = OLD.game_id;
 END IF;
 PERFORM set_config('clube.sync_origin', '', true);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_library_from_status ON public.game_statuses;
CREATE TRIGGER sync_library_from_status AFTER INSERT OR UPDATE OF status OR DELETE ON public.game_statuses
  FOR EACH ROW EXECUTE FUNCTION public.sync_library_from_status();

-- A log with "status depois da sessão" sets the game's status when it is the latest session.
CREATE OR REPLACE FUNCTION public.apply_log_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.status_after IS NULL OR (TG_OP = 'UPDATE' AND NEW.status_after IS NOT DISTINCT FROM OLD.status_after
                                 AND NEW.played_on IS NOT DISTINCT FROM OLD.played_on) THEN
  RETURN NULL;
 END IF;
 IF EXISTS (SELECT 1 FROM game_logs l WHERE l.user_id = NEW.user_id AND l.game_id = NEW.game_id AND l.id <> NEW.id
              AND l.status_after IS NOT NULL AND (l.played_on, l.created_at) > (NEW.played_on, NEW.created_at)) THEN
  RETURN NULL;
 END IF;
 INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, NEW.status_after)
 ON CONFLICT (user_id, game_id) DO UPDATE SET status = EXCLUDED.status WHERE s.status <> EXCLUDED.status;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS apply_log_status ON public.game_logs;
CREATE TRIGGER apply_log_status AFTER INSERT OR UPDATE OF status_after, played_on ON public.game_logs
  FOR EACH ROW EXECUTE FUNCTION public.apply_log_status();

-- Backfill (repeatable). The marker keeps sync_library_from_status from touching backlogs.
SELECT set_config('clube.sync_origin', 'library', true);
INSERT INTO public.game_statuses (user_id, game_id, status, created_at, updated_at)
 SELECT p.user_id, p.game_id, 'finished', coalesce(p.finished_at, p.updated_at), coalesce(p.finished_at, p.updated_at)
 FROM public.game_progress p WHERE p.status = 'finished'
 ON CONFLICT (user_id, game_id) DO NOTHING;
INSERT INTO public.game_statuses (user_id, game_id, status, created_at, updated_at)
 SELECT c.user_id, c.game_id, 'finished', c.created_at, c.created_at FROM public.completed_games c
 ON CONFLICT (user_id, game_id) DO NOTHING;
INSERT INTO public.game_statuses (user_id, game_id, status, created_at, updated_at)
 SELECT p.user_id, p.game_id, 'playing', coalesce(p.started_at, p.updated_at), p.updated_at
 FROM public.game_progress p WHERE p.status = 'started'
 ON CONFLICT (user_id, game_id) DO NOTHING;
INSERT INTO public.game_statuses (user_id, game_id, status, created_at, updated_at)
 SELECT b.user_id, b.game_id, 'want', b.created_at, b.created_at FROM public.backlogs b
 ON CONFLICT (user_id, game_id) DO NOTHING;
SELECT set_config('clube.sync_origin', '', true);

-- ---------------------------------------------------------------- RPCs
-- The profile's four highlights, in order. Other favorites of the account are kept, unplaced.
CREATE OR REPLACE FUNCTION public.set_favorite_games(game_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); wanted uuid[] := coalesce(game_ids, '{}'::uuid[]);
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF cardinality(wanted) > 4 OR cardinality(wanted) <> (SELECT count(DISTINCT g) FROM unnest(wanted) g) THEN
  RAISE EXCEPTION 'favorites_limit' USING ERRCODE = 'P0001', HINT = 'Escolha até quatro jogos diferentes.';
 END IF;
 IF EXISTS (SELECT 1 FROM unnest(wanted) g WHERE g IS NULL OR NOT EXISTS (SELECT 1 FROM games x WHERE x.id = g)) THEN
  RAISE EXCEPTION 'game_not_found' USING ERRCODE = 'P0001', HINT = 'Jogo não encontrado.';
 END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 UPDATE favorite_games f SET position = NULL WHERE f.user_id = me AND f.position IS NOT NULL;
 INSERT INTO favorite_games AS f (user_id, game_id, position)
 SELECT me, t.g, t.n::smallint FROM unnest(wanted) WITH ORDINALITY AS t(g, n)
 ON CONFLICT (user_id, game_id) DO UPDATE SET position = EXCLUDED.position;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', f.game_id, 'position', f.position) ORDER BY f.position), '[]'::jsonb)
         FROM favorite_games f WHERE f.user_id = me AND f.position IS NOT NULL);
END $$;

-- game_ids: every game of the list, in the new order.
CREATE OR REPLACE FUNCTION public.reorder_game_list(target_list uuid, game_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 PERFORM 1 FROM game_lists l WHERE l.id = target_list AND l.owner_id = auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
 IF game_ids IS NULL
    OR cardinality(game_ids) <> (SELECT count(*) FROM game_list_items i WHERE i.list_id = target_list)
    OR cardinality(game_ids) <> (SELECT count(DISTINCT g) FROM unnest(game_ids) g)
    OR EXISTS (SELECT 1 FROM unnest(game_ids) g WHERE NOT EXISTS (SELECT 1 FROM game_list_items i WHERE i.list_id = target_list AND i.game_id = g)) THEN
  RAISE EXCEPTION 'list_reorder_mismatch' USING ERRCODE = 'P0001', HINT = 'A lista mudou. Recarregue e ordene de novo.';
 END IF;
 UPDATE game_list_items i SET position = t.n
 FROM unnest(game_ids) WITH ORDINALITY AS t(g, n)
 WHERE i.list_id = target_list AND i.game_id = t.g AND i.position <> t.n;
END $$;

CREATE OR REPLACE FUNCTION public.follow_user(target_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF target_user IS NULL OR target_user = me THEN
  RAISE EXCEPTION 'follow_invalid' USING ERRCODE = 'P0001', HINT = 'Não é possível seguir a própria conta.';
 END IF;
 IF NOT consume_request_limit('social') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas ações em pouco tempo. Aguarde um minuto.';
 END IF;
 IF NOT can_view_profile(target_user) OR target_user = ANY (private.blocked_pair_ids()) THEN
  RAISE EXCEPTION 'follow_not_allowed' USING ERRCODE = 'P0001', HINT = 'Este perfil não está disponível.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('user_follows:' || me::text, 0));
 IF NOT EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = me AND f.followee_id = target_user)
    AND (SELECT count(*) FROM user_follows f WHERE f.follower_id = me) >= 1000 THEN
  RAISE EXCEPTION 'follow_limit_reached' USING ERRCODE = 'P0001', HINT = 'Limite de 1.000 pessoas seguidas.';
 END IF;
 INSERT INTO user_follows (follower_id, followee_id) VALUES (me, target_user) ON CONFLICT DO NOTHING;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.unfollow_user(target_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 DELETE FROM user_follows f WHERE f.follower_id = auth.uid() AND f.followee_id = target_user;
 RETURN false;
END $$;

-- Removes target_user from the caller's followers (softer than a block).
CREATE OR REPLACE FUNCTION public.remove_follower(target_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 DELETE FROM user_follows f WHERE f.follower_id = target_user AND f.followee_id = auth.uid();
 RETURN FOUND;
END $$;

-- Atividade -> Amigos: logs and new lists of the people the caller follows that the caller may
-- see (public or followers), newest first. SECURITY INVOKER: visibility is the tables' RLS.
CREATE OR REPLACE FUNCTION public.friend_activity(before timestamptz DEFAULT NULL, page_size integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 20), 100)); followed uuid[] := my_followee_ids(); items jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 SELECT coalesce(jsonb_agg(e.item ORDER BY e.created_at DESC, e.id DESC), '[]'::jsonb) INTO items FROM (
  SELECT x.created_at, x.id, x.item FROM (
   (SELECT l.created_at, l.id, jsonb_build_object(
      'kind', 'log', 'id', l.id, 'created_at', l.created_at,
      'user', jsonb_build_object('id', l.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop),
      'game', jsonb_build_object('id', g.id, 'title', g.title, 'image_url', g.image_url, 'release_year', g.release_year),
      'log', jsonb_build_object('played_on', l.played_on, 'status_after', l.status_after, 'rating', l.rating, 'liked', l.liked,
        'review', l.review, 'spoiler', l.spoiler, 'platform', l.platform, 'replay', l.replay, 'visibility', l.visibility)) AS item
    FROM game_logs l JOIN games g ON g.id = l.game_id LEFT JOIN profiles p ON p.id = l.user_id
    WHERE l.user_id = ANY (followed) AND l.visibility <> 'private' AND (before IS NULL OR l.created_at < before)
    ORDER BY l.created_at DESC LIMIT size)
   UNION ALL
   (SELECT gl.created_at, gl.id, jsonb_build_object(
      'kind', 'list', 'id', gl.id, 'created_at', gl.created_at,
      'user', jsonb_build_object('id', gl.owner_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop),
      'list', jsonb_build_object('id', gl.id, 'title', gl.title, 'description', gl.description, 'ranked', gl.ranked, 'visibility', gl.visibility,
        'item_count', (SELECT count(*) FROM game_list_items i WHERE i.list_id = gl.id),
        'covers', (SELECT coalesce(jsonb_agg(c.cover ORDER BY c.position), '[]'::jsonb)
                   FROM (SELECT i.position, jsonb_build_object('game_id', g.id, 'title', g.title, 'image_url', g.image_url) AS cover
                         FROM game_list_items i JOIN games g ON g.id = i.game_id WHERE i.list_id = gl.id ORDER BY i.position LIMIT 5) c))) AS item
    FROM game_lists gl LEFT JOIN profiles p ON p.id = gl.owner_id
    WHERE gl.owner_id = ANY (followed) AND gl.visibility <> 'private' AND (before IS NULL OR gl.created_at < before)
    ORDER BY gl.created_at DESC LIMIT size)
  ) x ORDER BY x.created_at DESC, x.id DESC LIMIT size) e;
 RETURN jsonb_build_object('items', items, 'following_count', cardinality(followed),
  'next_before', CASE WHEN jsonb_array_length(items) = size THEN items->(size - 1)->>'created_at' END);
END $$;

-- People from the caller's clubs they do not follow yet, most shared clubs first.
CREATE OR REPLACE FUNCTION public.follow_suggestions(max_results integer DEFAULT 12) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url,
   'avatar_crop', p.avatar_crop, 'bio', p.bio, 'shared_clubs', s.shared, 'club_names', to_jsonb(s.club_names), 'follows_me', s.follows_me)
   ORDER BY s.follows_me DESC, s.shared DESC, p.name, s.user_id), '[]'::jsonb)
 FROM (
  SELECT m.user_id, count(*) AS shared, array_agg(c.name ORDER BY c.name) AS club_names,
   EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = m.user_id AND f.followee_id = auth.uid()) AS follows_me
  FROM club_memberships m JOIN clubs c ON c.id = m.club_id
  WHERE m.club_id = ANY ((SELECT public.my_club_ids())::uuid[]) AND m.status = 'active' AND m.user_id <> auth.uid()
    AND NOT (m.user_id = ANY ((SELECT public.my_followee_ids())::uuid[]))
    AND NOT (m.user_id = ANY ((SELECT private.blocked_pair_ids())::uuid[]))
    AND NOT EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = auth.uid() AND f.followee_id = m.user_id)
  GROUP BY m.user_id
  ORDER BY follows_me DESC, shared DESC, m.user_id
  LIMIT greatest(1, least(coalesce(max_results, 12), 50))
 ) s LEFT JOIN profiles p ON p.id = s.user_id;
$$;

CREATE OR REPLACE FUNCTION public.follow_counts(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE WHEN can_view_profile(target_user) THEN jsonb_build_object(
  'followers', (SELECT count(*) FROM user_follows f WHERE f.followee_id = target_user),
  'following', (SELECT count(*) FROM user_follows f WHERE f.follower_id = target_user)) END;
$$;

-- Profile numbers over what the caller may see of target_user (RLS): the owner sees all of
-- their own, a follower sees public + followers, anyone else only public. ratings are the
-- stored half-star values (1-10); average_rating is on that scale too.
CREATE OR REPLACE FUNCTION public.profile_stats(target_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); follows jsonb := follow_counts(target_user);
 this_year date := date_trunc('year', (now() AT TIME ZONE 'UTC'))::date; result jsonb;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF follows IS NULL THEN RETURN jsonb_build_object('user_id', target_user, 'visible', false); END IF;
 SELECT jsonb_build_object(
  'user_id', target_user, 'visible', true, 'is_self', target_user = me,
  'is_following', EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = me AND f.followee_id = target_user),
  'follows_me', EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = target_user AND f.followee_id = me),
  'followers', follows->'followers', 'following', follows->'following',
  'logs', count(*), 'games_logged', count(DISTINCT l.game_id),
  'games_this_year', count(DISTINCT l.game_id) FILTER (WHERE l.played_on >= this_year),
  'reviews', count(*) FILTER (WHERE l.review IS NOT NULL), 'likes', count(*) FILTER (WHERE l.liked),
  'average_rating', round(avg(l.rating), 2),
  'rating_distribution', (SELECT jsonb_object_agg(b.n::text, (SELECT count(*) FROM game_logs r WHERE r.user_id = target_user AND r.rating = b.n))
                          FROM generate_series(1, 10) AS b(n)),
  'finished', (SELECT count(*) FROM (
     SELECT s.game_id FROM game_statuses s WHERE s.user_id = target_user AND s.status IN ('finished', 'completed')
     UNION SELECT r.game_id FROM game_logs r WHERE r.user_id = target_user AND r.status_after IN ('finished', 'completed')) done),
  'lists', (SELECT count(*) FROM game_lists gl WHERE gl.owner_id = target_user))
 INTO result FROM game_logs l WHERE l.user_id = target_user;
 RETURN result;
END $$;

DO $$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['guard_diary_write()', 'place_game_list_item()', 'touch_game_list()', 'unfollow_on_block()',
   'sync_status_from_library()', 'sync_library_from_status()', 'apply_log_status()'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
 END LOOP;
 FOREACH f IN ARRAY ARRAY['my_followee_ids()', 'social_profile_ids()', 'can_view_profile(uuid)',
   'set_favorite_games(uuid[])', 'reorder_game_list(uuid, uuid[])', 'follow_user(uuid)', 'unfollow_user(uuid)', 'remove_follower(uuid)',
   'friend_activity(timestamptz, integer)', 'follow_suggestions(integer)', 'follow_counts(uuid)', 'profile_stats(uuid)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION private.blocked_pair_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.blocked_pair_ids() TO authenticated, service_role;

COMMIT;

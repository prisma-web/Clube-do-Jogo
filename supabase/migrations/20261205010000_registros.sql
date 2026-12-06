-- ci: destructive-approved replaces the triggers apply_log_status and project_log_to_progress with one trigger that does both jobs; every function that deletes touches one person's rows of one game, and only when that person asks; the updates of this file fill the new columns, and the one delete removes logs that only said 'want' (no rating, review, like or platform), which game_statuses already holds
BEGIN;

LOCK TABLE public.game_logs IN ACCESS EXCLUSIVE MODE;
LOCK TABLE public.game_statuses, public.game_progress IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE public.account_preferences ADD COLUMN IF NOT EXISTS rating_scale smallint NOT NULL DEFAULT 5;
ALTER TABLE public.account_preferences DROP CONSTRAINT IF EXISTS account_preferences_rating_scale_check;
ALTER TABLE public.account_preferences ADD CONSTRAINT account_preferences_rating_scale_check CHECK (rating_scale IN (5, 10));

ALTER TABLE public.game_logs
  ADD COLUMN IF NOT EXISTS started_on date,
  ADD COLUMN IF NOT EXISTS started_precision text,
  ADD COLUMN IF NOT EXISTS ended_precision text DEFAULT 'day',
  ADD COLUMN IF NOT EXISTS feed_at timestamptz,
  ADD COLUMN IF NOT EXISTS implied boolean NOT NULL DEFAULT false;
ALTER TABLE public.game_logs DROP CONSTRAINT IF EXISTS game_logs_precision_check;
ALTER TABLE public.game_logs ADD CONSTRAINT game_logs_precision_check CHECK (
  (started_precision IS NULL) = (started_on IS NULL)
  AND coalesce(started_precision, 'day') IN ('day', 'month', 'year')
  AND coalesce(ended_precision, 'day') IN ('day', 'month', 'year'));
CREATE INDEX IF NOT EXISTS game_logs_game ON public.game_logs (user_id, game_id);
CREATE INDEX IF NOT EXISTS game_logs_news ON public.game_logs (user_id, feed_at DESC) WHERE feed_at IS NOT NULL;

CREATE OR REPLACE FUNCTION private.half_stars(rating numeric) RETURNS smallint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN rating > 0 THEN least(10, greatest(1, round(rating)))::smallint END;
$$;

CREATE OR REPLACE FUNCTION private.half_star_details(details jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT jsonb_object_agg(d.key, private.half_stars((d.value #>> '{}')::numeric))
 FROM jsonb_each(CASE WHEN jsonb_typeof(details) = 'object' THEN details ELSE '{}'::jsonb END) d
 WHERE d.key IN ('graphics', 'gameplay', 'story', 'music', 'fun') AND jsonb_typeof(d.value) = 'number' AND (d.value #>> '{}')::numeric > 0;
$$;

CREATE OR REPLACE FUNCTION private.local_today() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'America/Fortaleza')::date; $$;

CREATE OR REPLACE FUNCTION private.current_log(person uuid, game uuid, ignored uuid DEFAULT NULL) RETURNS public.game_logs
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT l FROM game_logs l
 WHERE l.user_id = person AND l.game_id = game AND l.status_after IS NOT NULL AND l.id IS DISTINCT FROM ignored
 ORDER BY l.status_after IN ('playing', 'paused') DESC, l.played_on DESC, l.created_at DESC, l.id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_rating(person uuid, game uuid) RETURNS public.game_logs
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT l FROM game_logs l WHERE l.user_id = person AND l.game_id = game AND l.rating IS NOT NULL
 ORDER BY coalesce(l.status_after IN ('playing', 'paused'), false) DESC, l.played_on DESC, l.created_at DESC, l.id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.in_open_cycle(person uuid, game uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM club_cycles cc
  JOIN club_memberships m ON m.club_id = cc.club_id AND m.user_id = person AND m.status = 'active'
  JOIN clubs c ON c.id = cc.club_id AND c.archived_at IS NULL
  WHERE cc.status = 'active' AND cc.game_id = game);
$$;

CREATE OR REPLACE FUNCTION private.refresh_game_status(person uuid, game uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest text := (private.current_log(person, game)).status_after;
BEGIN
 IF latest IS NULL THEN
  DELETE FROM game_statuses s WHERE s.user_id = person AND s.game_id = game AND s.status <> 'want';
 ELSE
  INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (person, game, latest)
  ON CONFLICT (user_id, game_id) DO UPDATE SET status = EXCLUDED.status WHERE s.status <> EXCLUDED.status;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_diary_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF current_setting('clube.registro', true) = 'restore' THEN RETURN NEW; END IF;
 IF auth.uid() IS NOT NULL AND pg_trigger_depth() = 1 AND coalesce(current_setting('clube.registro', true), '') = ''
    AND NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 IF TG_TABLE_NAME = 'game_logs' THEN
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.game_id <> OLD.game_id) THEN
   RAISE EXCEPTION 'Record identity is immutable';
  END IF;
  IF greatest(NEW.played_on, NEW.started_on) > (now() AT TIME ZONE 'UTC')::date + 1 THEN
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
 IF TG_TABLE_NAME IN ('game_logs', 'game_statuses') AND TG_OP = 'INSERT' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(concat('registro:', NEW.user_id, NEW.game_id), 0));
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.shape_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 mode text := coalesce(current_setting('clube.registro', true), '');
 undated CONSTANT date := '1900-01-01';
 was game_logs; latest game_logs; open boolean; first_day date;
BEGIN
 IF mode = 'restore' THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN was := OLD; ELSE NEW.feed_at := NULL; END IF;
 open := coalesce(NEW.status_after IN ('playing', 'paused'), false);
 IF mode = '' THEN NEW.implied := false; END IF;

 IF mode = '' AND (NEW.status_after, NEW.played_on) IS DISTINCT FROM (was.status_after, was.played_on) THEN
  IF NEW.played_on IS DISTINCT FROM was.played_on OR was.status_after IN ('playing', 'paused') THEN
   NEW.ended_precision := CASE WHEN NEW.played_on <> undated THEN 'day' END;
  END IF;
  IF open AND NEW.played_on <> undated AND (NEW.started_on IS NULL OR NEW.played_on < NEW.started_on OR NEW.started_on = was.played_on) THEN
   NEW.started_on := NEW.played_on;
   NEW.started_precision := 'day';
  END IF;
  latest := private.current_log(NEW.user_id, NEW.game_id, NEW.id);
  IF TG_OP = 'INSERT' AND latest.id IS NOT NULL AND latest.feed_at IS NULL AND NEW.status_after IS DISTINCT FROM 'want'
     AND (latest.status_after IN ('playing', 'paused') OR NOT (open OR NEW.replay))
     AND (latest.started_on IS NULL OR NEW.played_on >= latest.started_on) THEN
   IF latest.started_on IS NOT NULL THEN
    NEW.started_on := latest.started_on;
    NEW.started_precision := latest.started_precision;
   END IF;
   NEW.status_after := coalesce(NEW.status_after, latest.status_after);
   NEW.platform := coalesce(NEW.platform, latest.platform);
   IF NEW.rating IS NULL THEN
    NEW.rating := latest.rating;
    NEW.rating_details := coalesce(NEW.rating_details, latest.rating_details);
   END IF;
   PERFORM set_config('clube.registro', 'restore', true);
   DELETE FROM game_logs l WHERE l.id = latest.id;
   PERFORM set_config('clube.registro', '', true);
  ELSIF open AND NEW.played_on < latest.played_on THEN
   NEW.status_after := NULL;
  ELSIF NEW.status_after IS NOT NULL AND latest.status_after IN ('playing', 'paused') AND NEW.played_on >= latest.played_on THEN
   PERFORM set_config('clube.registro', 'restore', true);
   UPDATE game_logs l SET status_after = NULL, ended_precision = 'day' WHERE l.id = latest.id;
   PERFORM set_config('clube.registro', '', true);
  END IF;
  open := coalesce(NEW.status_after IN ('playing', 'paused'), false);
 END IF;

 NEW.started_on := date_trunc(NEW.started_precision, NEW.started_on::timestamp)::date;
 IF open THEN
  NEW.ended_precision := NULL;
  IF NEW.played_on = undated THEN NEW.played_on := coalesce(NEW.started_on, private.local_today()); END IF;
 ELSIF NEW.ended_precision IS NULL THEN
  NEW.played_on := coalesce(NEW.started_on, undated);
 ELSE
  first_day := date_trunc(NEW.ended_precision, NEW.played_on::timestamp)::date;
  IF NEW.started_on > (first_day + ('1 ' || NEW.ended_precision)::interval)::date - 1 THEN
   NEW.started_on := NULL;
   NEW.started_precision := NULL;
  END IF;
  IF NEW.ended_precision <> 'day' THEN NEW.played_on := greatest(first_day, NEW.started_on); END IF;
 END IF;

 IF mode <> 'implied' AND (
     (NEW.status_after IN ('finished', 'completed', 'abandoned') AND NEW.status_after IS DISTINCT FROM was.status_after)
     OR (NEW.rating IS NOT NULL AND was.rating IS NULL) OR (NEW.review IS NOT NULL AND was.review IS NULL)) THEN
  NEW.feed_at := now();
 END IF;
 IF mode = 'on' AND TG_OP = 'UPDATE' AND to_jsonb(NEW) - 'updated_at' = to_jsonb(OLD) - 'updated_at' THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS shape_log ON public.game_logs;
CREATE TRIGGER shape_log BEFORE INSERT OR UPDATE ON public.game_logs FOR EACH ROW EXECUTE FUNCTION public.shape_log();

CREATE OR REPLACE FUNCTION public.project_diary_progress(
  target_user uuid, target_game uuid, next_status text, set_rating boolean, next_rating numeric, next_details jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 previous_origin text := coalesce(current_setting('clube.sync_origin', true), '');
 details jsonb := CASE WHEN next_details = '{}'::jsonb THEN NULL ELSE next_details END;
BEGIN
 IF NOT private.in_open_cycle(target_user, target_game) THEN RETURN; END IF;
 IF set_rating AND EXISTS (SELECT 1 FROM game_progress p WHERE p.user_id = target_user AND p.game_id = target_game
     AND private.half_stars(p.rating) IS NOT DISTINCT FROM next_rating
     AND private.half_star_details(p.rating_details) IS NOT DISTINCT FROM private.half_star_details(details)) THEN
  set_rating := false;
 END IF;
 PERFORM set_config('clube.sync_origin', 'status', true);
 IF next_status IS NULL AND next_rating IS NULL THEN
  UPDATE game_progress p SET rating = NULL, rating_mode = 'simple', rating_details = NULL, updated_at = now()
  WHERE set_rating AND p.user_id = target_user AND p.game_id = target_game;
 ELSE
  INSERT INTO game_progress AS p (user_id, game_id, status, started_at, finished_at, rating, rating_mode, rating_details, updated_at)
  VALUES (target_user, target_game, coalesce(next_status, 'started'), now(),
          CASE WHEN next_status = 'finished' THEN now() END,
          CASE WHEN set_rating THEN next_rating END,
          CASE WHEN set_rating AND details IS NOT NULL THEN 'detailed' ELSE 'simple' END,
          CASE WHEN set_rating THEN details END,
          now())
  ON CONFLICT (user_id, game_id) DO UPDATE SET
   status = coalesce(next_status, CASE WHEN p.status = 'not_started' THEN 'started' ELSE p.status END),
   started_at = coalesce(p.started_at, now()),
   finished_at = CASE
     WHEN next_status IS NULL THEN p.finished_at
     WHEN next_status = 'finished' THEN CASE WHEN p.status = 'finished' THEN coalesce(p.finished_at, now()) ELSE now() END
     ELSE NULL END,
   rating = CASE WHEN set_rating THEN next_rating ELSE p.rating END,
   rating_mode = CASE WHEN NOT set_rating THEN p.rating_mode WHEN details IS NOT NULL THEN 'detailed' ELSE 'simple' END,
   rating_details = CASE WHEN set_rating THEN details ELSE p.rating_details END,
   updated_at = now();
 END IF;
 PERFORM set_config('clube.sync_origin', previous_origin, true);
END $$;

CREATE OR REPLACE FUNCTION public.apply_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE fresh game_logs; was game_logs; person uuid; game uuid; rated game_logs;
BEGIN
 IF current_setting('clube.registro', true) = 'restore' THEN RETURN NULL; END IF;
 IF TG_OP <> 'DELETE' THEN fresh := NEW; END IF;
 IF TG_OP <> 'INSERT' THEN was := OLD; END IF;
 person := coalesce(fresh.user_id, was.user_id);
 game := coalesce(fresh.game_id, was.game_id);
 IF TG_OP = 'DELETE' AND NOT (EXISTS (SELECT 1 FROM auth.users u WHERE u.id = person) AND EXISTS (SELECT 1 FROM games g WHERE g.id = game)) THEN
  RETURN NULL;
 END IF;
 IF coalesce(fresh.status_after, was.status_after) IS NOT NULL
    AND (fresh.status_after, fresh.played_on) IS DISTINCT FROM (was.status_after, was.played_on) THEN
  PERFORM private.refresh_game_status(person, game);
 END IF;
 IF coalesce(fresh.rating, was.rating) IS NOT NULL AND (fresh.rating, fresh.rating_details, fresh.played_on, fresh.status_after)
      IS DISTINCT FROM (was.rating, was.rating_details, was.played_on, was.status_after) THEN
  rated := private.current_rating(person, game);
  PERFORM project_diary_progress(person, game, NULL, true, rated.rating, rated.rating_details);
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS apply_log_status ON public.game_logs;
DROP TRIGGER IF EXISTS project_log_to_progress ON public.game_logs;
DROP FUNCTION IF EXISTS public.apply_log_status();
DROP FUNCTION IF EXISTS public.project_log_to_progress();
DROP TRIGGER IF EXISTS apply_log ON public.game_logs;
CREATE TRIGGER apply_log AFTER INSERT OR UPDATE OR DELETE ON public.game_logs FOR EACH ROW EXECUTE FUNCTION public.apply_log();

CREATE OR REPLACE FUNCTION public.log_from_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 mode text := coalesce(current_setting('clube.registro', true), '');
 today date := private.local_today();
 moment CONSTANT interval := '10 minutes';
 person uuid; game uuid; wanted text; before text; latest game_logs; opening boolean; was_open boolean;
BEGIN
 IF mode = 'restore' THEN RETURN NULL; END IF;
 IF TG_OP <> 'INSERT' THEN person := OLD.user_id; game := OLD.game_id; before := OLD.status; END IF;
 IF TG_OP <> 'DELETE' THEN person := NEW.user_id; game := NEW.game_id; wanted := NEW.status; END IF;
 IF TG_OP = 'DELETE' AND NOT (EXISTS (SELECT 1 FROM auth.users u WHERE u.id = person) AND EXISTS (SELECT 1 FROM games g WHERE g.id = game)) THEN
  RETURN NULL;
 END IF;
 latest := private.current_log(person, game);
 IF latest.status_after IS NOT DISTINCT FROM wanted THEN RETURN NULL; END IF;
 opening := wanted IN ('playing', 'paused');
 was_open := latest.status_after IN ('playing', 'paused');
 PERFORM set_config('clube.registro', 'implied', true);
 IF coalesce(wanted, 'want') = 'want' THEN
  IF latest.feed_at IS NULL AND latest.status_after = before THEN
   DELETE FROM game_logs l WHERE l.id = latest.id;
  ELSIF latest.id IS NOT NULL THEN
   PERFORM private.refresh_game_status(person, game);
  END IF;
 ELSIF was_open AND NOT opening AND latest.feed_at IS NULL AND latest.created_at > now() - moment
       AND (private.current_log(person, game, latest.id)).status_after = wanted THEN
  DELETE FROM game_logs l WHERE l.id = latest.id;
 ELSIF latest.id IS NULL OR (opening AND latest.status_after IN ('finished', 'completed') AND latest.updated_at < now() - moment) THEN
  INSERT INTO game_logs (user_id, game_id, status_after, played_on, ended_precision, visibility, implied)
  VALUES (person, game, wanted, today, NULL, 'private', true);
 ELSE
  UPDATE game_logs l SET status_after = wanted,
   played_on = CASE WHEN opening = was_open THEN l.played_on WHEN opening THEN coalesce(l.started_on, today) ELSE today END,
   ended_precision = CASE WHEN opening = was_open THEN l.ended_precision WHEN opening THEN NULL ELSE 'day' END
  WHERE l.id = latest.id;
 END IF;
 PERFORM set_config('clube.registro', mode, true);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS log_from_status ON public.game_statuses;
CREATE TRIGGER log_from_status AFTER INSERT OR UPDATE OF status OR DELETE ON public.game_statuses
  FOR EACH ROW EXECUTE FUNCTION public.log_from_status();

CREATE OR REPLACE FUNCTION public.sync_status_from_library() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mode text := coalesce(current_setting('clube.registro', true), '');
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
  IF TG_OP = 'INSERT' OR NEW.status <> OLD.status THEN
   IF NEW.status = 'finished' THEN
    INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, 'finished')
    ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'finished' WHERE s.status NOT IN ('finished', 'completed');
   ELSIF NEW.status = 'started' THEN
    INSERT INTO game_statuses AS s (user_id, game_id, status) VALUES (NEW.user_id, NEW.game_id, 'playing')
    ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'playing' WHERE s.status IN ('want', 'paused');
   END IF;
  END IF;
  IF NEW.rating IS NOT NULL OR (TG_OP = 'UPDATE' AND OLD.rating IS NOT NULL AND NEW.status <> 'not_started') THEN
   PERFORM set_config('clube.registro', 'implied', true);
   UPDATE game_logs l SET rating = private.half_stars(NEW.rating), rating_details = private.half_star_details(NEW.rating_details)
   WHERE l.id = (private.current_log(NEW.user_id, NEW.game_id)).id
     AND (l.rating, l.rating_details) IS DISTINCT FROM (private.half_stars(NEW.rating), private.half_star_details(NEW.rating_details));
   PERFORM set_config('clube.registro', mode, true);
  END IF;
 END IF;
 PERFORM set_config('clube.sync_origin', '', true);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_status_from_library ON public.game_progress;
CREATE TRIGGER sync_status_from_library AFTER INSERT OR UPDATE OF status, rating, rating_details ON public.game_progress
  FOR EACH ROW EXECUTE FUNCTION public.sync_status_from_library();

CREATE OR REPLACE FUNCTION private.game_snapshot(person uuid, game uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object(
  'logs', (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.id), '[]'::jsonb) FROM game_logs l WHERE l.user_id = person AND l.game_id = game),
  'statuses', (SELECT coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) FROM game_statuses s WHERE s.user_id = person AND s.game_id = game),
  'backlogs', (SELECT coalesce(jsonb_agg(to_jsonb(b)), '[]'::jsonb) FROM backlogs b WHERE b.user_id = person AND b.game_id = game),
  'progress', (SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) FROM game_progress p WHERE p.user_id = person AND p.game_id = game));
$$;

CREATE OR REPLACE FUNCTION private.game_answer(person uuid, game uuid, before jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('status', now.state #> '{statuses,0,status}', 'logs', now.state->'logs',
  'undo', CASE WHEN before <> now.state THEN jsonb_build_object('game_id', game, 'before', before, 'after', now.state) END)
 FROM (SELECT private.game_snapshot(person, game) AS state) now;
$$;

CREATE OR REPLACE FUNCTION private.begin_registro_change(game uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF NOT EXISTS (SELECT 1 FROM games g WHERE g.id = game) THEN
  RAISE EXCEPTION 'game_not_found' USING ERRCODE = 'P0001', HINT = 'Jogo não encontrado.';
 END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(concat('registro:', me, game), 0));
 RETURN me;
END $$;

CREATE OR REPLACE FUNCTION public.save_registro(target_game uuid, registro jsonb, expected_status text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 me uuid := private.begin_registro_change(target_game);
 target uuid := (registro->>'id')::uuid;
 before jsonb := private.game_snapshot(me, target_game);
 latest game_logs := private.current_log(me, target_game);
 fields jsonb; saved game_logs; found_log boolean; was_open boolean; opening boolean;
BEGIN
 IF target IS NULL THEN RAISE EXCEPTION 'Invalid registro' USING ERRCODE = '22023'; END IF;
 SELECT * INTO saved FROM game_logs l WHERE l.id = target;
 found_log := FOUND;
 IF found_log AND (saved.user_id, saved.game_id) IS DISTINCT FROM (me, target_game) THEN
  RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501';
 END IF;
 IF expected_status IS NOT NULL AND saved.status_after IS DISTINCT FROM expected_status
    AND saved.status_after IS DISTINCT FROM registro->>'status_after' THEN
  RAISE EXCEPTION 'registro_changed' USING ERRCODE = 'P0001', HINT = 'Este jogo mudou em outro lugar. Confira e tente de novo.';
 END IF;
 IF NOT found_log THEN
  saved := jsonb_populate_record(NULL::game_logs, jsonb_build_object(
   'id', target, 'user_id', me, 'game_id', target_game, 'played_on', private.local_today(), 'created_at', now(), 'updated_at', now(),
   'liked', false, 'spoiler', false, 'implied', false, 'replay', latest.id IS NOT NULL AND registro->>'status_after' = 'playing',
   'visibility', coalesce((SELECT p.diary_visibility FROM account_preferences p WHERE p.user_id = me), 'public')));
 END IF;
 was_open := saved.status_after IN ('playing', 'paused');
 SELECT coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb) INTO fields FROM jsonb_each(registro) f
 WHERE f.key IN ('status_after', 'started_on', 'started_precision', 'played_on', 'ended_precision', 'rating', 'rating_details',
   'review', 'spoiler', 'platform', 'visibility') AND NOT (f.key IN ('played_on', 'spoiler', 'visibility') AND f.value = 'null'::jsonb);
 saved := jsonb_populate_record(saved, fields);
 saved.implied := saved.implied AND NOT fields ? 'visibility';
 IF coalesce(saved.status_after, 'want') = 'want' AND fields ? 'status_after' THEN
  RAISE EXCEPTION 'Invalid registro' USING ERRCODE = '22023';
 END IF;
 opening := saved.status_after IN ('playing', 'paused');
 IF opening AND latest.status_after IN ('playing', 'paused') AND latest.id <> target THEN
  RETURN private.game_answer(me, target_game);
 END IF;
 IF opening THEN saved.played_on := coalesce(saved.started_on, CASE WHEN was_open THEN saved.played_on ELSE private.local_today() END); END IF;
 PERFORM set_config('clube.registro', 'on', true);
 IF found_log THEN
  UPDATE game_logs l SET status_after = saved.status_after, started_on = saved.started_on, started_precision = saved.started_precision,
   played_on = saved.played_on, ended_precision = saved.ended_precision, rating = saved.rating, rating_details = saved.rating_details,
   review = saved.review, spoiler = saved.spoiler, platform = saved.platform, visibility = saved.visibility, implied = saved.implied
  WHERE l.id = target;
 ELSE
  INSERT INTO game_logs SELECT saved.*;
 END IF;
 PERFORM set_config('clube.registro', '', true);
 RETURN private.game_answer(me, target_game, before);
END $$;

CREATE OR REPLACE FUNCTION public.delete_registro(target_game uuid, target_registro uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := private.begin_registro_change(target_game); before jsonb := private.game_snapshot(me, target_game);
BEGIN
 DELETE FROM game_logs l WHERE l.id = target_registro AND l.user_id = me AND l.game_id = target_game;
 IF FOUND AND (private.current_log(me, target_game)).id IS NULL AND private.in_open_cycle(me, target_game) THEN
  PERFORM set_config('clube.sync_origin', 'status', true);
  UPDATE game_progress p SET status = 'not_started', started_at = NULL, finished_at = NULL, updated_at = now()
  WHERE p.user_id = me AND p.game_id = target_game AND p.status <> 'not_started';
  PERFORM set_config('clube.sync_origin', '', true);
 END IF;
 RETURN private.game_answer(me, target_game, before);
END $$;

CREATE OR REPLACE FUNCTION public.undo_registro(undo jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 game uuid := (undo->>'game_id')::uuid;
 me uuid := private.begin_registro_change(game);
 mine jsonb := jsonb_build_object('user_id', me, 'game_id', game);
 now_is jsonb := private.game_snapshot(me, game);
 was jsonb := undo->'before';
BEGIN
 IF now_is = was THEN RETURN private.game_answer(me, game); END IF;
 IF now_is IS DISTINCT FROM undo->'after' THEN
  RAISE EXCEPTION 'registro_changed' USING ERRCODE = 'P0001', HINT = 'Este jogo mudou em outro lugar. Confira e tente de novo.';
 END IF;
 PERFORM set_config('clube.registro', 'restore', true);
 PERFORM set_config('clube.sync_origin', 'library', true);
 DELETE FROM game_logs l WHERE l.user_id = me AND l.game_id = game;
 INSERT INTO game_logs SELECT r.* FROM jsonb_array_elements(was->'logs') e, jsonb_populate_record(NULL::game_logs, e || mine) r;
 DELETE FROM game_statuses s WHERE s.user_id = me AND s.game_id = game;
 INSERT INTO game_statuses SELECT r.* FROM jsonb_array_elements(was->'statuses') e, jsonb_populate_record(NULL::game_statuses, e || mine) r;
 PERFORM set_config('clube.sync_origin', 'status', true);
 IF was->'backlogs' <> now_is->'backlogs' THEN
  DELETE FROM backlogs b WHERE b.user_id = me AND b.game_id = game;
  INSERT INTO backlogs SELECT r.* FROM jsonb_array_elements(was->'backlogs') e, jsonb_populate_record(NULL::backlogs, e || mine) r;
 END IF;
 IF was->'progress' <> now_is->'progress' AND private.in_open_cycle(me, game) THEN
  DELETE FROM game_progress p WHERE p.user_id = me AND p.game_id = game;
  INSERT INTO game_progress SELECT r.* FROM jsonb_array_elements(was->'progress') e, jsonb_populate_record(NULL::game_progress, e || mine) r;
 END IF;
 PERFORM set_config('clube.sync_origin', '', true);
 PERFORM set_config('clube.registro', '', true);
 RETURN private.game_answer(me, game);
END $$;

CREATE OR REPLACE FUNCTION public.seed_cycle_ratings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE previous_origin text := coalesce(current_setting('clube.sync_origin', true), '');
BEGIN
 IF NEW.status <> 'active' OR NEW.game_id IS NULL
    OR (TG_OP = 'UPDATE' AND (NEW.status, NEW.game_id) IS NOT DISTINCT FROM (OLD.status, OLD.game_id)) THEN RETURN NULL; END IF;
 PERFORM set_config('clube.sync_origin', 'status', true);
 INSERT INTO game_progress AS p (user_id, game_id, status, rating, rating_mode, rating_details)
 SELECT m.user_id, NEW.game_id, 'not_started', r.rating, CASE WHEN r.rating_details <> '{}' THEN 'detailed' ELSE 'simple' END, nullif(r.rating_details, '{}')
 FROM club_memberships m CROSS JOIN LATERAL private.current_rating(m.user_id, NEW.game_id) r
 WHERE m.club_id = NEW.club_id AND m.status = 'active' AND r.rating IS NOT NULL AND r.visibility <> 'private'
 ON CONFLICT (user_id, game_id) DO UPDATE SET rating = EXCLUDED.rating, rating_mode = EXCLUDED.rating_mode, rating_details = EXCLUDED.rating_details
 WHERE p.rating IS NULL;
 PERFORM set_config('clube.sync_origin', previous_origin, true);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS seed_cycle_ratings ON public.club_cycles;
CREATE TRIGGER seed_cycle_ratings AFTER INSERT OR UPDATE OF status, game_id ON public.club_cycles
  FOR EACH ROW EXECUTE FUNCTION public.seed_cycle_ratings();

CREATE OR REPLACE FUNCTION private.log_card(l public.game_logs) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT jsonb_build_object('kind', 'log', 'id', l.id, 'created_at', coalesce(l.feed_at, l.created_at), 'user', private.person_card(l.user_id),
  'game', jsonb_build_object('id', g.id, 'title', g.title, 'image_url', g.image_url, 'release_year', g.release_year),
  'log', jsonb_build_object('played_on', l.played_on, 'status_after', l.status_after, 'rating', l.rating, 'liked', l.liked,
   'review', l.review, 'spoiler', l.spoiler, 'platform', l.platform, 'replay', l.replay, 'visibility', l.visibility,
   'started_on', l.started_on, 'started_precision', l.started_precision, 'ended_precision', l.ended_precision))
 FROM games g WHERE g.id = l.game_id;
$$;

CREATE OR REPLACE FUNCTION private.grouped_activity(people uuid[], page_size integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH news AS (
  SELECT l, l.user_id, l.feed_at, CASE WHEN l.review IS NULL THEN (l.feed_at AT TIME ZONE 'America/Fortaleza')::date::text ELSE l.id::text END AS bundle
  FROM game_logs l JOIN games g ON g.id = l.game_id AND g.custom_club_id IS NULL
  WHERE l.user_id = ANY (people) AND l.visibility <> 'private' AND l.feed_at IS NOT NULL
 ), bundles AS (
  SELECT array_agg(n.l ORDER BY n.feed_at DESC, (n.l).id) AS logs, max(n.feed_at) AS at
  FROM news n GROUP BY n.user_id, n.bundle ORDER BY max(n.feed_at) DESC, n.user_id LIMIT page_size
 )
 SELECT coalesce(jsonb_agg(private.log_card(b.logs[1]) || CASE WHEN cardinality(b.logs) > 1 THEN jsonb_build_object('group', jsonb_build_object(
   'count', cardinality(b.logs),
   'items', (SELECT jsonb_agg(private.log_card(b.logs[place]) - 'user' - 'kind' ORDER BY place) FROM generate_series(1, least(50, cardinality(b.logs))) place))) ELSE '{}'::jsonb END
   ORDER BY b.at DESC, (b.logs[1]).id), '[]'::jsonb) FROM bundles b;
$$;

CREATE OR REPLACE FUNCTION public.explore_friends() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE since timestamptz := now() - interval '90 days'; friends uuid[]; libraries uuid[];
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 friends := private.friend_ids();
 libraries := readable_library_user_ids();
 RETURN jsonb_build_object(
  'friends', cardinality(friends),
  'playing', (SELECT coalesce(jsonb_agg(jsonb_build_object('user', private.person_card(p.user_id), 'since', p.at,
     'game', jsonb_build_object('id', p.game_id, 'title', p.title, 'image_url', p.image_url, 'release_year', p.release_year))
     ORDER BY p.at DESC, p.user_id, p.game_id), '[]'::jsonb)
    FROM (SELECT a.user_id, a.game_id, a.at, g.title, g.image_url, g.release_year FROM (
      SELECT s.user_id, s.game_id, s.status, s.updated_at AS at FROM game_statuses s
      WHERE s.user_id = ANY (friends) AND s.user_id = ANY (libraries)
      UNION ALL
      (SELECT DISTINCT ON (l.user_id, l.game_id) l.user_id, l.game_id, l.status_after, l.created_at FROM game_logs l
       WHERE l.user_id = ANY (friends) AND NOT (l.user_id = ANY (libraries)) AND l.visibility <> 'private' AND l.status_after IS NOT NULL
       ORDER BY l.user_id, l.game_id, l.status_after IN ('playing', 'paused') DESC, l.played_on DESC, l.created_at DESC)) a
     JOIN games g ON g.id = a.game_id AND g.custom_club_id IS NULL
     WHERE a.status = 'playing' AND a.at > since ORDER BY a.at DESC, a.user_id, a.game_id LIMIT 12) p),
  'activity', private.grouped_activity(friends, 12),
  'lists', (SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).created_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT l FROM game_lists l
    WHERE l.owner_id = ANY (friends) AND l.visibility <> 'private' AND private.list_has_games(l.id)
    ORDER BY l.created_at DESC, l.id LIMIT 8) r));
END $$;

CREATE OR REPLACE FUNCTION public.explore_home() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
BEGIN
 PERFORM private.assure_reader();
 RETURN jsonb_build_object(
  'posts', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'summary', s.summary, 'cover_url', s.cover_url,
     'link', s.link, 'published_at', s.published_at) ORDER BY s.published_at DESC, s.id), '[]'::jsonb)
    FROM (SELECT * FROM staff_posts WHERE published_at <= now() ORDER BY published_at DESC, id LIMIT 5) s),
  'trending', trending_games(12),
  'reviews', (SELECT coalesce(jsonb_agg(private.log_card(r.l) ORDER BY (r.l).feed_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT x.l FROM (
     SELECT c.l, row_number() OVER (PARTITION BY (c.l).user_id ORDER BY (c.l).feed_at DESC) AS turn FROM (
      SELECT l FROM game_logs l JOIN games g ON g.id = l.game_id AND g.custom_club_id IS NULL
      WHERE l.visibility = 'public' AND l.review IS NOT NULL AND l.feed_at IS NOT NULL AND char_length(l.review) >= 40
      ORDER BY l.feed_at DESC LIMIT 100) c) x
    WHERE x.turn <= 2 ORDER BY (x.l).feed_at DESC, (x.l).id LIMIT 8) r),
  'lists', (SELECT coalesce(jsonb_agg(private.list_card(r.l) ORDER BY (r.l).updated_at DESC, (r.l).id), '[]'::jsonb) FROM (
    SELECT x.l FROM (
     SELECT c.l, row_number() OVER (PARTITION BY (c.l).owner_id ORDER BY (c.l).updated_at DESC) AS turn FROM (
      SELECT l FROM game_lists l WHERE l.visibility = 'public' AND private.list_has_games(l.id, 3)
      ORDER BY l.updated_at DESC LIMIT 100) c) x
    WHERE x.turn <= 2 ORDER BY (x.l).updated_at DESC, (x.l).id LIMIT 8) r),
  'people', search_people(sort => 'suggested', page_size => 12)->'items');
END $$;

SELECT set_config('clube.registro', 'restore', true);

DELETE FROM public.game_logs l
WHERE l.status_after = 'want' AND l.rating IS NULL AND l.review IS NULL AND NOT l.liked AND l.platform IS NULL
 AND EXISTS (SELECT 1 FROM public.game_statuses s WHERE s.user_id = l.user_id AND s.game_id = l.game_id);

UPDATE public.game_logs l SET feed_at = l.created_at
WHERE l.feed_at IS NULL AND NOT l.implied AND (l.rating IS NOT NULL OR l.review IS NOT NULL OR l.status_after IN ('finished', 'completed', 'abandoned'));

UPDATE public.game_logs l SET status_after = NULL
WHERE l.status_after IN ('playing', 'paused') AND EXISTS (SELECT 1 FROM public.game_logs later
  WHERE later.user_id = l.user_id AND later.game_id = l.game_id AND later.status_after IS NOT NULL
   AND (later.played_on, later.created_at, later.id) > (l.played_on, l.created_at, l.id));

UPDATE public.game_logs l SET ended_precision = NULL WHERE l.played_on = '1900-01-01';

UPDATE public.game_logs l SET started_on = l.played_on, started_precision = 'day', ended_precision = NULL
WHERE l.status_after IN ('playing', 'paused');

UPDATE public.game_logs l SET status_after = s.status, ended_precision = CASE
  WHEN s.status IN ('playing', 'paused') OR l.status_after IN ('playing', 'paused') THEN NULL ELSE l.ended_precision END
FROM public.game_statuses s
WHERE s.user_id = l.user_id AND s.game_id = l.game_id AND s.status NOT IN ('want', l.status_after)
 AND l.id = (private.current_log(s.user_id, s.game_id)).id
 AND NOT (s.status IN ('playing', 'paused') AND l.status_after IN ('finished', 'completed'));

INSERT INTO public.game_logs (user_id, game_id, status_after, played_on, ended_precision, rating, rating_details, visibility, implied, created_at, updated_at)
SELECT s.user_id, s.game_id, s.status,
 CASE WHEN s.status IN ('playing', 'paused') THEN (s.updated_at AT TIME ZONE 'America/Fortaleza')::date ELSE '1900-01-01' END, NULL,
 private.half_stars(p.rating), CASE WHEN p.rating IS NOT NULL THEN private.half_star_details(p.rating_details) END, 'private', true, s.updated_at, s.updated_at
FROM public.game_statuses s
LEFT JOIN public.game_progress p ON p.user_id = s.user_id AND p.game_id = s.game_id
 AND (private.current_rating(s.user_id, s.game_id)).id IS NULL
WHERE s.status <> 'want' AND (private.current_log(s.user_id, s.game_id)).status_after IS DISTINCT FROM s.status;

SELECT set_config('clube.registro', '', true);

REVOKE ALL ON FUNCTION private.half_stars(numeric), private.half_star_details(jsonb), private.local_today(),
 private.current_log(uuid, uuid, uuid), private.current_rating(uuid, uuid), private.in_open_cycle(uuid, uuid),
 private.refresh_game_status(uuid, uuid), private.game_snapshot(uuid, uuid), private.game_answer(uuid, uuid, jsonb),
 private.begin_registro_change(uuid), private.grouped_activity(uuid[], integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.grouped_activity(uuid[], integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.shape_log(), public.apply_log(), public.log_from_status(), public.seed_cycle_ratings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_registro(uuid, jsonb, text), public.delete_registro(uuid, uuid), public.undo_registro(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_registro(uuid, jsonb, text), public.delete_registro(uuid, uuid), public.undo_registro(jsonb) TO authenticated;

COMMIT;

BEGIN;

CREATE TABLE IF NOT EXISTS private.registro_undos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  game_id uuid NOT NULL,
  before jsonb NOT NULL,
  after jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS registro_undos_created_at ON private.registro_undos (created_at);
REVOKE ALL ON private.registro_undos FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.game_answer(person uuid, game uuid, before jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 state jsonb := private.game_snapshot(person, game);
 token uuid;
BEGIN
 IF before <> state THEN
  DELETE FROM private.registro_undos u WHERE u.created_at < now() - interval '1 day';
  INSERT INTO private.registro_undos (user_id, game_id, before, after) VALUES (person, game, before, state) RETURNING id INTO token;
 END IF;
 RETURN jsonb_build_object('status', state #> '{statuses,0,status}', 'logs', state->'logs',
  'undo', CASE WHEN token IS NOT NULL THEN jsonb_build_object('id', token, 'game_id', game) END);
END $$;

CREATE OR REPLACE FUNCTION public.undo_registro(undo jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 game uuid := (undo->>'game_id')::uuid;
 me uuid := private.begin_registro_change(game);
 mine jsonb := jsonb_build_object('user_id', me, 'game_id', game);
 now_is jsonb := private.game_snapshot(me, game);
 saved private.registro_undos;
 was jsonb;
BEGIN
 SELECT * INTO saved FROM private.registro_undos u WHERE u.id = (undo->>'id')::uuid AND u.user_id = me AND u.game_id = game;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'registro_changed' USING ERRCODE = 'P0001', HINT = 'Este jogo mudou em outro lugar. Confira e tente de novo.';
 END IF;
 was := saved.before;
 IF now_is = was THEN RETURN private.game_answer(me, game); END IF;
 IF now_is IS DISTINCT FROM saved.after THEN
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

CREATE OR REPLACE FUNCTION public.stamp_member_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF current_user = 'authenticated' THEN NEW.created_at := now(); END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER stamp_member_log BEFORE INSERT ON public.game_logs FOR EACH ROW EXECUTE FUNCTION public.stamp_member_log();

REVOKE ALL ON FUNCTION public.stamp_member_log() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.game_answer(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.undo_registro(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_registro(jsonb) TO authenticated;

COMMIT;

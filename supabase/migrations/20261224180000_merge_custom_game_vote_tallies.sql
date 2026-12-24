BEGIN;

CREATE OR REPLACE FUNCTION public.merge_custom_game(custom_game uuid, official_game uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 custom games; official games; r record; n bigint; moved jsonb := '{}'::jsonb; merged bigint := 0;
 disabled text[] := '{}'; trigger_name text; fav record;
BEGIN
 IF custom_game IS NULL OR official_game IS NULL OR custom_game = official_game THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001';
 END IF;
 PERFORM 1 FROM games WHERE id IN (custom_game, official_game) ORDER BY id FOR UPDATE;
 SELECT * INTO custom FROM games WHERE id = custom_game;
 SELECT * INTO official FROM games WHERE id = official_game;
 IF custom.id IS NULL OR custom.custom_club_id IS NULL OR official.id IS NULL THEN
  RAISE EXCEPTION 'custom_game_not_found' USING ERRCODE = 'P0001';
 END IF;
 IF custom.merged_into IS NOT NULL THEN
  IF custom.merged_into = official_game THEN
   RETURN jsonb_build_object('custom_game', custom_game, 'official_game', official_game, 'already_merged', true);
  END IF;
  RAISE EXCEPTION 'custom_game_merged' USING ERRCODE = 'P0001';
 END IF;
 IF official.custom_club_id IS NOT NULL THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'The target must be a catalog game.';
 END IF;
 IF EXISTS (SELECT 1 FROM ranking_snapshots a JOIN ranking_snapshots b
              ON b.club_id = a.club_id AND b.voting_month = a.voting_month AND b.game_id = official_game
            WHERE a.game_id = custom_game)
    OR EXISTS (SELECT 1 FROM cycle_progress_snapshots a JOIN cycle_progress_snapshots b
              ON b.club_id = a.club_id AND b.cycle_month = a.cycle_month AND b.user_id = a.user_id AND b.game_id = official_game
            WHERE a.game_id = custom_game) THEN
  RAISE EXCEPTION 'custom_game_merge_conflict' USING ERRCODE = 'P0001',
    HINT = 'A frozen ranking or progress snapshot has both games.';
 END IF;

 FOR r IN
  SELECT DISTINCT t.tgrelid::regclass AS tbl, t.tgname
  FROM pg_trigger t
  WHERE NOT t.tgisinternal AND t.tgenabled = 'O'
    AND t.tgrelid IN (SELECT c.conrelid FROM pg_constraint c
                      WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass
                        AND c.conrelid <> 'public.games'::regclass)
 LOOP
  EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', r.tbl, r.tgname);
  disabled := disabled || format('%s|%s', r.tbl, r.tgname);
 END LOOP;

 DELETE FROM votes c USING votes o
 WHERE c.game_id = custom_game AND o.game_id = official_game
   AND o.club_id = c.club_id AND o.user_id = c.user_id AND o.vote_month = c.vote_month;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM private.club_vote_tallies o USING private.club_vote_tallies c
 WHERE o.game_id = official_game AND c.game_id = custom_game AND o.club_id = c.club_id AND o.vote_month = c.vote_month;
 UPDATE private.club_vote_tallies t SET (would_play, neutral, would_not_play, added_at, updated_at) = (
  SELECT count(*) FILTER (WHERE v.choice = 'would_play'), count(*) FILTER (WHERE v.choice = 'neutral'),
         count(*) FILTER (WHERE v.choice = 'would_not_play'), min(v.created_at), now()
  FROM votes v
  WHERE v.club_id = t.club_id AND v.vote_month = t.vote_month AND v.game_id IN (custom_game, official_game)
    AND v.choice IN ('would_play', 'neutral', 'would_not_play'))
 WHERE t.game_id = custom_game;
 DELETE FROM backlogs c USING backlogs o WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM completed_games c USING completed_games o WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_list_items c USING game_list_items o WHERE c.game_id = custom_game AND o.game_id = official_game AND o.list_id = c.list_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 FOR fav IN
  DELETE FROM favorite_games c USING favorite_games o
  WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id
  RETURNING c.user_id, c.position
 LOOP
  merged := merged + 1;
  IF fav.position IS NOT NULL THEN
   UPDATE favorite_games SET position = fav.position
   WHERE user_id = fav.user_id AND game_id = official_game AND position IS NULL;
  END IF;
 END LOOP;
 DELETE FROM game_statuses o USING game_statuses c
 WHERE o.game_id = official_game AND c.game_id = custom_game AND o.user_id = c.user_id AND c.updated_at > o.updated_at;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_statuses c USING game_statuses o
 WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_progress o USING game_progress c
 WHERE o.game_id = official_game AND c.game_id = custom_game AND o.user_id = c.user_id AND c.updated_at > o.updated_at;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_progress c USING game_progress o
 WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;

 FOR r IN
  SELECT c.conrelid::regclass AS tbl, c.conrelid::regclass::text AS name, a.attname AS col
  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass AND c.conrelid <> 'public.games'::regclass
  ORDER BY 2, 3
 LOOP
  EXECUTE format('UPDATE %s SET %I = $2 WHERE %I = $1', r.tbl, r.col, r.col) USING custom_game, official_game;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN moved := moved || jsonb_build_object(r.name || '.' || r.col, n); END IF;
 END LOOP;

 FOREACH trigger_name IN ARRAY disabled LOOP
  EXECUTE format('ALTER TABLE %s ENABLE TRIGGER %I', split_part(trigger_name, '|', 1), split_part(trigger_name, '|', 2));
 END LOOP;

 UPDATE club_cycle_changes SET before_cycle = jsonb_set(before_cycle, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND before_cycle->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('club_cycle_changes.before_cycle', n); END IF;
 UPDATE club_cycle_changes SET after_cycle = jsonb_set(after_cycle, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND after_cycle->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('club_cycle_changes.after_cycle', n); END IF;
 UPDATE notification_outbox SET payload = jsonb_set(payload, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND payload->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('notification_outbox.payload', n); END IF;
 UPDATE user_notifications SET payload = jsonb_set(payload, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND payload->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('user_notifications.payload', n); END IF;
 UPDATE profiles SET backdrop_game_ids = array_replace(backdrop_game_ids, custom_game, official_game)
 WHERE custom_game = ANY (backdrop_game_ids);
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('profiles.backdrop_game_ids', n); END IF;

 PERFORM set_config('clube.custom_game_write', 'on', true);
 UPDATE games SET merged_into = official_game, merged_at = now() WHERE id = custom_game;
 PERFORM set_config('clube.custom_game_write', '', true);
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (custom.custom_club_id, NULL, 'custom_game.merge',
         jsonb_build_object('game_id', custom_game, 'official_game_id', official_game, 'title', custom.title));
 RETURN jsonb_build_object('custom_game', custom_game, 'official_game', official_game,
                           'moved', moved, 'deduplicated', merged, 'remaining', private.game_reference_count(custom_game));
END $$;

COMMIT;

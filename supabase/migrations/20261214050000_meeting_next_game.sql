-- ci: destructive-approved replaces create_club_meeting(uuid, text, text, text, timestamptz, text, text, uuid) with the same function plus a trailing optional meeting_game argument in one transaction, so every live caller keeps working; release_cycle_meetings deletes only the meeting-game notices of a cycle being undone, as announce_club_cycle does for cycle_started; no other data change
BEGIN;

ALTER TABLE public.club_meetings ADD COLUMN IF NOT EXISTS awaiting_next_cycle boolean NOT NULL DEFAULT false;
ALTER TABLE public.club_meetings DROP CONSTRAINT IF EXISTS club_meetings_awaiting_next_cycle_check;
ALTER TABLE public.club_meetings ADD CONSTRAINT club_meetings_awaiting_next_cycle_check CHECK (NOT awaiting_next_cycle OR cycle_id IS NULL);
CREATE INDEX IF NOT EXISTS club_meetings_awaiting_next_cycle ON public.club_meetings (club_id) WHERE awaiting_next_cycle;

CREATE OR REPLACE FUNCTION public.meeting_label(target public.club_meetings) RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
 SELECT coalesce(
  nullif(btrim(target.title), ''),
  (SELECT 'Encontro de ' || g.title FROM club_cycles c JOIN games g ON g.id = c.game_id WHERE c.id = target.cycle_id),
  CASE WHEN target.awaiting_next_cycle THEN 'Encontro do próximo jogo' END,
  'Encontro do clube');
$$;

CREATE OR REPLACE FUNCTION public.notify_meeting(
  m public.club_meetings, target_kind text, recipients uuid[], push_recipients uuid[] DEFAULT NULL,
  extra jsonb DEFAULT '{}'::jsonb, target_dedupe text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE club clubs; zone text; label text := meeting_label(m); moment text; actor_name text; title text; body text;
 game_bound boolean := target_kind = 'meeting_changed' AND coalesce(extra->'changed', '[]'::jsonb) = '["game"]'::jsonb;
 game_confirmed boolean := game_bound AND m.status = 'scheduled';
BEGIN
 SELECT c.* INTO club FROM clubs c WHERE c.id = m.club_id;
 SELECT s.timezone INTO zone FROM club_settings s WHERE s.club_id = m.club_id;
 moment = CASE WHEN m.starts_at IS NULL THEN NULL
   ELSE to_char(m.starts_at AT TIME ZONE coalesce(zone, 'America/Fortaleza'), 'DD/MM "às" HH24:MI') END;
 SELECT coalesce(nullif(btrim(p.name), ''), 'Alguém') INTO actor_name FROM profiles p WHERE p.id = auth.uid();
 title = CASE
   WHEN game_confirmed THEN 'Encontro confirmado'
   WHEN game_bound THEN 'Jogo definido'
   WHEN target_kind = 'meeting_proposed' THEN coalesce(actor_name, 'Alguém') || ' propôs um encontro'
   WHEN target_kind = 'meeting_created' THEN 'Novo encontro em planejamento'
   WHEN target_kind = 'meeting_scheduled' THEN 'Encontro marcado'
   WHEN target_kind = 'meeting_changed' THEN 'Encontro alterado'
   WHEN target_kind = 'meeting_cancelled' THEN 'Encontro cancelado'
   WHEN target_kind = 'meeting_rsvp_reminder' THEN 'Você vai ao encontro?'
   ELSE 'O encontro é daqui a pouco' END || ' · ' || club.name;
 body = CASE
   WHEN game_confirmed THEN label || ' confirmado' || coalesce(' — ' || moment, '') || '.'
   WHEN game_bound THEN label || ': jogo definido.'
   WHEN target_kind = 'meeting_proposed' THEN label || '. Aprove ou recuse a proposta.'
   WHEN target_kind = 'meeting_created' THEN label || '. Sugira datas e lugares.'
   WHEN target_kind = 'meeting_scheduled' THEN label || coalesce(' — ' || moment, '') || '. Você vai?'
   WHEN target_kind = 'meeting_changed' THEN label || coalesce(' — agora ' || moment, '') || '.'
   WHEN target_kind = 'meeting_cancelled' THEN label || coalesce(' (' || moment || ')', '') || ' foi cancelado.'
   WHEN target_kind = 'meeting_rsvp_reminder' THEN label || coalesce(' é em ' || moment, '') || '. Responda se você vai.'
   ELSE label || coalesce(' começa em ' || moment, '') || '.' END;
 RETURN notify_users(recipients, m.club_id, target_kind, auth.uid(),
  jsonb_build_object('meeting_id', m.id, 'title', label, 'status', m.status, 'starts_at', m.starts_at, 'mode', m.mode,
    'location_name', m.location_name, 'club_name', club.name, 'club_slug', club.slug, 'actor_name', actor_name) || coalesce(extra, '{}'::jsonb),
  '/c/' || club.slug || '/encontros/' || m.id, title, body, target_dedupe, push_recipients);
END $$;

DROP FUNCTION IF EXISTS public.create_club_meeting(uuid, text, text, text, timestamptz, text, text, uuid);
CREATE OR REPLACE FUNCTION public.create_club_meeting(
  target_club uuid, meeting_title text DEFAULT NULL, meeting_mode text DEFAULT 'in_person', meeting_notes text DEFAULT NULL,
  meeting_starts_at timestamptz DEFAULT NULL, place_name text DEFAULT NULL, place_url text DEFAULT NULL, target_cycle uuid DEFAULT NULL,
  meeting_game text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor text := club_role(target_club); manager boolean; m club_meetings; cycle uuid; opt uuid; waiting boolean := false;
 clean_place text := nullif(btrim(place_name), ''); clean_url text := nullif(btrim(place_url), '');
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 manager = actor IN ('owner', 'admin');
 IF meeting_mode IS NULL OR meeting_mode NOT IN ('in_person', 'online') THEN
  RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Escolha presencial ou online.';
 END IF;
 IF meeting_game IS NOT NULL AND meeting_game NOT IN ('current', 'next', 'none') THEN
  RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Escolha de qual jogo é o encontro.';
 END IF;
 IF meeting_starts_at IS NOT NULL AND meeting_starts_at <= now() THEN
  RAISE EXCEPTION 'meeting_time_past' USING ERRCODE = 'P0001', HINT = 'Escolha uma data no futuro.';
 END IF;
 IF NOT consume_request_limit('meeting') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas ações em pouco tempo. Aguarde um minuto.';
 END IF;
 PERFORM 1 FROM clubs c WHERE c.id = target_club FOR UPDATE;
 IF (SELECT count(*) FROM club_meetings x WHERE x.club_id = target_club AND x.status IN ('proposed', 'planning', 'scheduled')) >= 20 THEN
  RAISE EXCEPTION 'meeting_limit_reached' USING ERRCODE = 'P0001', HINT = 'O clube já tem 20 encontros em aberto. Conclua ou cancele algum.';
 END IF;
 IF NOT manager AND (SELECT count(*) FROM club_meetings x WHERE x.club_id = target_club AND x.created_by = auth.uid() AND x.status = 'proposed') >= 3 THEN
  RAISE EXCEPTION 'meeting_proposal_limit' USING ERRCODE = 'P0001', HINT = 'Você já tem 3 propostas esperando aprovação.';
 END IF;
 IF meeting_game = 'next' THEN
  waiting = true;
 ELSIF meeting_game = 'none' THEN
  cycle = NULL;
 ELSIF target_cycle IS NOT NULL THEN
  SELECT c.id INTO cycle FROM club_cycles c WHERE c.id = target_cycle AND c.club_id = target_club;
  IF cycle IS NULL THEN RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Ciclo inválido para este clube.'; END IF;
 ELSE
  SELECT c.id INTO cycle FROM club_cycles c WHERE c.club_id = target_club AND c.status = 'active';
  IF cycle IS NULL AND meeting_game = 'current' THEN
   RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'O clube ainda não tem um jogo atual.';
  END IF;
 END IF;
 INSERT INTO club_meetings (club_id, cycle_id, awaiting_next_cycle, title, status, mode, starts_at, location_name, location_url, notes, created_by, decided_by, decided_at)
 VALUES (target_club, cycle, waiting, nullif(btrim(meeting_title), ''),
  CASE WHEN NOT manager THEN 'proposed' WHEN meeting_starts_at IS NOT NULL THEN 'scheduled' ELSE 'planning' END,
  meeting_mode,
  CASE WHEN manager THEN meeting_starts_at END, CASE WHEN manager THEN clean_place END, CASE WHEN manager THEN clean_url END,
  nullif(btrim(meeting_notes), ''), auth.uid(),
  CASE WHEN manager AND meeting_starts_at IS NOT NULL THEN auth.uid() END,
  CASE WHEN manager AND meeting_starts_at IS NOT NULL THEN now() END)
 RETURNING * INTO m;
 IF NOT manager THEN
  IF meeting_starts_at IS NOT NULL THEN
   INSERT INTO club_meeting_options (meeting_id, club_id, kind, starts_at, proposed_by)
   VALUES (m.id, m.club_id, 'time', meeting_starts_at, auth.uid()) RETURNING id INTO opt;
   INSERT INTO club_meeting_option_votes (option_id, meeting_id, club_id, user_id) VALUES (opt, m.id, m.club_id, auth.uid());
  END IF;
  IF clean_place IS NOT NULL OR clean_url IS NOT NULL THEN
   INSERT INTO club_meeting_options (meeting_id, club_id, kind, location_name, location_url, proposed_by)
   VALUES (m.id, m.club_id, 'place', clean_place, clean_url, auth.uid()) RETURNING id INTO opt;
   INSERT INTO club_meeting_option_votes (option_id, meeting_id, club_id, user_id) VALUES (opt, m.id, m.club_id, auth.uid());
  END IF;
 END IF;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.create', jsonb_build_object('meeting_id', m.id, 'status', m.status, 'game', coalesce(meeting_game, 'current')));
 IF m.status = 'proposed' THEN
  PERFORM notify_meeting(m, 'meeting_proposed', club_member_ids(m.club_id, ARRAY['owner', 'admin']), NULL, '{}'::jsonb, 'meeting-proposed:' || m.id);
 ELSIF m.status = 'scheduled' THEN
  PERFORM notify_meeting(m, 'meeting_scheduled', club_member_ids(m.club_id), NULL, '{}'::jsonb, 'meeting-scheduled:' || m.id);
 ELSE
  PERFORM notify_meeting(m, 'meeting_created', club_member_ids(m.club_id), NULL, '{}'::jsonb, 'meeting-created:' || m.id);
 END IF;
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

CREATE OR REPLACE FUNCTION public.update_club_meeting(target_meeting uuid, changes jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; before club_meetings; actor text; manager boolean; changed text[] := '{}'; moment timestamptz; club uuid;
BEGIN
 IF changes ? 'game' THEN
  SELECT x.club_id INTO club FROM club_meetings x WHERE x.id = target_meeting;
  IF club IS NOT NULL AND club_role(club) IS NOT NULL THEN PERFORM 1 FROM clubs c WHERE c.id = club FOR UPDATE; END IF;
 END IF;
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 before = m;
 manager = actor IN ('owner', 'admin');
 IF changes IS NULL OR jsonb_typeof(changes) <> 'object'
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(changes) k WHERE k NOT IN ('title', 'mode', 'notes', 'starts_at', 'location_name', 'location_url', 'game')) THEN
  RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Alteração inválida.';
 END IF;
 IF NOT manager AND NOT (m.status = 'proposed' AND m.created_by = auth.uid() AND NOT changes ?| ARRAY['starts_at', 'location_name', 'location_url']) THEN
  RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501';
 END IF;
 IF m.status IN ('cancelled', 'done') THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Este encontro já foi encerrado.';
 END IF;
 IF changes ? 'title' THEN m.title = nullif(btrim(changes->>'title'), ''); END IF;
 IF changes ? 'notes' THEN m.notes = nullif(btrim(changes->>'notes'), ''); END IF;
 IF changes ? 'mode' THEN
  IF changes->>'mode' IS NULL OR changes->>'mode' NOT IN ('in_person', 'online') THEN
   RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Escolha presencial ou online.';
  END IF;
  m.mode = changes->>'mode';
 END IF;
 IF changes ? 'game' THEN
  IF changes->>'game' = 'current' THEN
   SELECT c.id INTO m.cycle_id FROM club_cycles c WHERE c.club_id = m.club_id AND c.status = 'active';
   IF m.cycle_id IS NULL THEN RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'O clube ainda não tem um jogo atual.'; END IF;
   m.awaiting_next_cycle = false;
  ELSIF changes->>'game' = 'next' THEN
   m.cycle_id = NULL; m.awaiting_next_cycle = true;
  ELSIF changes->>'game' = 'none' THEN
   m.cycle_id = NULL; m.awaiting_next_cycle = false;
  ELSE
   RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Escolha de qual jogo é o encontro.';
  END IF;
 END IF;
 IF changes ? 'location_name' THEN m.location_name = nullif(btrim(changes->>'location_name'), ''); END IF;
 IF changes ? 'location_url' THEN m.location_url = nullif(btrim(changes->>'location_url'), ''); END IF;
 IF changes ? 'starts_at' THEN
  IF m.status <> 'scheduled' THEN
   RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'A data é definida na decisão do encontro.';
  END IF;
  BEGIN
   moment = (changes->>'starts_at')::timestamptz;
  EXCEPTION WHEN others THEN
   RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Data inválida.';
  END;
  IF moment IS NULL THEN RAISE EXCEPTION 'meeting_time_required' USING ERRCODE = 'P0001', HINT = 'Um encontro marcado precisa de data e hora.'; END IF;
  IF moment IS DISTINCT FROM before.starts_at AND moment <= now() THEN
   RAISE EXCEPTION 'meeting_time_past' USING ERRCODE = 'P0001', HINT = 'Escolha uma data no futuro.';
  END IF;
  m.starts_at = moment;
 END IF;
 IF m.starts_at IS DISTINCT FROM before.starts_at THEN changed = array_append(changed, 'time'); END IF;
 IF m.location_name IS DISTINCT FROM before.location_name OR m.location_url IS DISTINCT FROM before.location_url THEN changed = array_append(changed, 'place'); END IF;
 IF m.mode IS DISTINCT FROM before.mode THEN changed = array_append(changed, 'mode'); END IF;
 UPDATE club_meetings x
 SET title = m.title, notes = m.notes, mode = m.mode, location_name = m.location_name, location_url = m.location_url,
     starts_at = m.starts_at, cycle_id = m.cycle_id, awaiting_next_cycle = m.awaiting_next_cycle, updated_at = now(),
     changed_at = CASE WHEN before.status = 'scheduled' AND cardinality(changed) > 0 THEN now() ELSE x.changed_at END
 WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.update', jsonb_build_object('meeting_id', m.id, 'changed', changed,
   'before', jsonb_build_object('starts_at', before.starts_at, 'location_name', before.location_name, 'location_url', before.location_url, 'mode', before.mode,
     'cycle_id', before.cycle_id, 'awaiting_next_cycle', before.awaiting_next_cycle)));
 IF before.status = 'scheduled' AND cardinality(changed) > 0 THEN
  PERFORM notify_meeting(m, 'meeting_changed', club_member_ids(m.club_id), NULL,
   jsonb_build_object('changed', changed, 'previous_starts_at', before.starts_at, 'previous_location_name', before.location_name));
 END IF;
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

CREATE OR REPLACE FUNCTION public.cancel_club_meeting(target_meeting uuid, reason text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text; previous text; engaged uuid[];
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 IF actor NOT IN ('owner', 'admin') AND NOT (m.status = 'proposed' AND m.created_by = auth.uid()) THEN
  RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501';
 END IF;
 IF m.status NOT IN ('proposed', 'planning', 'scheduled') THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Este encontro já foi encerrado.';
 END IF;
 previous = m.status;
 UPDATE club_meetings x SET status = 'cancelled', cancelled_at = now(), cancel_reason = nullif(btrim(reason), ''), awaiting_next_cycle = false, updated_at = now()
 WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.cancel', jsonb_build_object('meeting_id', m.id, 'previous_status', previous));
 SELECT coalesce(array_agg(DISTINCT e.user_id), '{}'::uuid[]) INTO engaged FROM (
  SELECT r.user_id FROM club_meeting_rsvps r WHERE r.meeting_id = m.id
  UNION SELECT v.user_id FROM club_meeting_option_votes v WHERE v.meeting_id = m.id
  UNION SELECT o.proposed_by FROM club_meeting_options o WHERE o.meeting_id = m.id
  UNION SELECT m.created_by) e
 JOIN club_memberships mem ON mem.club_id = m.club_id AND mem.user_id = e.user_id AND mem.status = 'active';
 PERFORM notify_meeting(m, 'meeting_cancelled',
  CASE WHEN previous = 'proposed' THEN engaged ELSE club_member_ids(m.club_id) END, engaged,
  jsonb_build_object('reason', m.cancel_reason, 'previous_status', previous), 'meeting-cancelled:' || m.id);
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

CREATE OR REPLACE FUNCTION public.complete_club_meeting(target_meeting uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text;
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 IF actor NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
 IF m.status <> 'scheduled' THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Só encontros marcados podem ser concluídos.';
 END IF;
 IF m.starts_at > now() THEN
  RAISE EXCEPTION 'meeting_not_started' USING ERRCODE = 'P0001', HINT = 'O encontro ainda não aconteceu.';
 END IF;
 UPDATE club_meetings x SET status = 'done', completed_at = now(), awaiting_next_cycle = false, updated_at = now() WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.done', jsonb_build_object('meeting_id', m.id));
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

CREATE OR REPLACE FUNCTION public.bind_waiting_meetings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings;
BEGIN
 FOR m IN
  UPDATE club_meetings x SET cycle_id = NEW.id, awaiting_next_cycle = false, updated_at = now()
  WHERE x.club_id = NEW.club_id AND x.awaiting_next_cycle AND x.status IN ('proposed', 'planning', 'scheduled')
  RETURNING x.*
 LOOP
  PERFORM notify_meeting(m, 'meeting_changed',
   CASE WHEN m.status = 'proposed' THEN club_member_ids(m.club_id, ARRAY['owner', 'admin']) ELSE club_member_ids(m.club_id) END,
   CASE WHEN m.status = 'scheduled' THEN NULL ELSE '{}'::uuid[] END,
   jsonb_build_object('changed', jsonb_build_array('game')), 'meeting-game:' || m.id || ':' || NEW.id);
 END LOOP;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS bind_waiting_meetings ON public.club_cycles;
CREATE TRIGGER bind_waiting_meetings AFTER INSERT ON public.club_cycles
  FOR EACH ROW WHEN (NEW.status = 'active') EXECUTE FUNCTION public.bind_waiting_meetings();

CREATE OR REPLACE FUNCTION public.release_cycle_meetings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 DELETE FROM user_notifications n
 WHERE n.club_id = OLD.club_id AND n.kind = 'meeting_changed'
   AND n.dedupe_key IN (SELECT 'meeting-game:' || x.id || ':' || OLD.id FROM club_meetings x WHERE x.cycle_id = OLD.id);
 UPDATE club_meetings x SET cycle_id = NULL, awaiting_next_cycle = true, updated_at = now()
 WHERE x.cycle_id = OLD.id AND x.status IN ('proposed', 'planning', 'scheduled');
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS release_cycle_meetings ON public.club_cycles;
CREATE TRIGGER release_cycle_meetings BEFORE DELETE ON public.club_cycles
  FOR EACH ROW WHEN (OLD.status = 'active') EXECUTE FUNCTION public.release_cycle_meetings();

REVOKE ALL ON FUNCTION public.bind_waiting_meetings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_cycle_meetings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_meeting(public.club_meetings, text, uuid[], uuid[], jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.meeting_label(public.club_meetings) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meeting_label(public.club_meetings) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.create_club_meeting(uuid, text, text, text, timestamptz, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_club_meeting(uuid, text, text, text, timestamptz, text, text, uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.update_club_meeting(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_club_meeting(uuid, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.cancel_club_meeting(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_club_meeting(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.complete_club_meeting(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_club_meeting(uuid) TO authenticated;

COMMIT;

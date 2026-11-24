-- Phase 2 meetings (docs/product-direction.md §4, §9).
--
-- States: proposed -> planning -> scheduled -> done, and cancelled from any of the first three.
--   'proposed' is the extra state for a member's proposal waiting for an admin ("Membros podem
--   criar uma proposta, que o admin aprova"); an admin's meeting starts in 'planning', or in
--   'scheduled' when the date is given at creation.
-- Members read everything of their clubs (RLS through my_club_ids(), statement level). Every
-- write goes through the SECURITY DEFINER RPCs below, which check club_role() (active member of
-- a non-archived club with an assured session). The child tables repeat club_id so their
-- policies need no join, and each RPC touches club_meetings.updated_at so one realtime
-- subscription on club_meetings tells a screen that anything about the meeting changed.
--
-- Reminders (meeting_reminders, service role only) are recomputed by triggers whenever the
-- schedule, an RSVP or a membership changes:
--   no answer -> 7 days, 3 days and 1 day before      (rsvp_7d, rsvp_3d, rsvp_1d)
--   "maybe"   -> 2 days before                         (maybe_2d)
--   "going"   -> 3 hours before                        (going_3h)
-- Moments already in the past are not scheduled. A new date discards every reminder of the old
-- one. claim_due_meeting_reminders (service role, called by /api/push/worker) turns due
-- reminders into notifications + push jobs; when several are due at once for one person (the
-- worker was down) only the latest is sent.
--
-- Stable errors (ERRCODE P0001, message = key, hint = Portuguese text):
--   meeting_invalid            unknown mode/kind/field, empty option, foreign cycle or option
--   meeting_invalid_state      the action does not apply to the meeting's current state
--   meeting_time_required      deciding or rescheduling without a date
--   meeting_time_past          a date that is not in the future
--   meeting_not_scheduled      RSVP on a meeting that is not scheduled
--   meeting_not_started        marking as done before the meeting's date
--   meeting_limit_reached      20 open meetings in the club
--   meeting_proposal_limit     3 pending proposals by the same member
--   meeting_option_limit       20 suggestions of one kind in a meeting
--   rate_limited               more than 60 meeting actions in a minute
-- Text limits are the named CHECK constraints (23514): club_meetings_title_limit,
-- club_meetings_notes_limit, club_meetings_location_name_limit, club_meetings_location_url_valid,
-- club_meetings_cancel_reason_limit, club_meeting_options_location_name_limit,
-- club_meeting_options_location_url_valid, club_meeting_rsvps_reason_limit.
-- 42501 'Membership required' (not an active member, or no such meeting) and
-- 'Action not permitted' (member trying an admin action).
BEGIN;

CREATE TABLE IF NOT EXISTS public.club_meetings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 cycle_id uuid REFERENCES public.club_cycles(id) ON DELETE SET NULL,
 title text,
 status text NOT NULL DEFAULT 'planning',
 mode text NOT NULL DEFAULT 'in_person',
 starts_at timestamptz,
 location_name text,
 location_url text,
 notes text,
 created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 decided_at timestamptz,
 changed_at timestamptz,
 cancelled_at timestamptz,
 cancel_reason text,
 completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT club_meetings_status_check CHECK (status IN ('proposed', 'planning', 'scheduled', 'cancelled', 'done')),
 CONSTRAINT club_meetings_mode_check CHECK (mode IN ('in_person', 'online')),
 CONSTRAINT club_meetings_schedule_check CHECK (status NOT IN ('scheduled', 'done') OR starts_at IS NOT NULL),
 CONSTRAINT club_meetings_title_limit CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 120),
 CONSTRAINT club_meetings_notes_limit CHECK (notes IS NULL OR char_length(notes) <= 2000),
 CONSTRAINT club_meetings_location_name_limit CHECK (location_name IS NULL OR char_length(location_name) BETWEEN 1 AND 160),
 CONSTRAINT club_meetings_location_url_valid CHECK (location_url IS NULL OR (char_length(location_url) <= 500 AND location_url ~ '^https://[^[:space:]]+$')),
 CONSTRAINT club_meetings_cancel_reason_limit CHECK (cancel_reason IS NULL OR char_length(cancel_reason) <= 280)
);
CREATE INDEX IF NOT EXISTS club_meetings_club_status ON public.club_meetings (club_id, status, starts_at);
CREATE INDEX IF NOT EXISTS club_meetings_club_created ON public.club_meetings (club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS club_meetings_cycle ON public.club_meetings (cycle_id) WHERE cycle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_meetings_upcoming ON public.club_meetings (starts_at) WHERE status = 'scheduled';

CREATE TABLE IF NOT EXISTS public.club_meeting_options (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 meeting_id uuid NOT NULL REFERENCES public.club_meetings(id) ON DELETE CASCADE,
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 kind text NOT NULL,
 starts_at timestamptz,
 location_name text,
 location_url text,
 proposed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT club_meeting_options_kind_check CHECK (kind IN ('time', 'place')),
 CONSTRAINT club_meeting_options_shape CHECK (
  (kind = 'time' AND starts_at IS NOT NULL AND location_name IS NULL AND location_url IS NULL)
  OR (kind = 'place' AND starts_at IS NULL AND (location_name IS NOT NULL OR location_url IS NOT NULL))),
 CONSTRAINT club_meeting_options_location_name_limit CHECK (location_name IS NULL OR char_length(location_name) BETWEEN 1 AND 160),
 CONSTRAINT club_meeting_options_location_url_valid CHECK (location_url IS NULL OR (char_length(location_url) <= 500 AND location_url ~ '^https://[^[:space:]]+$'))
);
CREATE INDEX IF NOT EXISTS club_meeting_options_meeting ON public.club_meeting_options (meeting_id, kind, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS club_meeting_options_time_key ON public.club_meeting_options (meeting_id, starts_at) WHERE kind = 'time';
CREATE INDEX IF NOT EXISTS club_meeting_options_club ON public.club_meeting_options (club_id);

-- Natural key (option_id, user_id); the surrogate id keeps realtime DELETE events (which carry
-- only the primary key and are not filtered by RLS) free of user ids.
CREATE TABLE IF NOT EXISTS public.club_meeting_option_votes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 option_id uuid NOT NULL REFERENCES public.club_meeting_options(id) ON DELETE CASCADE,
 meeting_id uuid NOT NULL REFERENCES public.club_meetings(id) ON DELETE CASCADE,
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT club_meeting_option_votes_key UNIQUE (option_id, user_id)
);
CREATE INDEX IF NOT EXISTS club_meeting_option_votes_meeting ON public.club_meeting_option_votes (meeting_id);
CREATE INDEX IF NOT EXISTS club_meeting_option_votes_club ON public.club_meeting_option_votes (club_id);
CREATE INDEX IF NOT EXISTS club_meeting_option_votes_user ON public.club_meeting_option_votes (user_id);

CREATE TABLE IF NOT EXISTS public.club_meeting_rsvps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 meeting_id uuid NOT NULL REFERENCES public.club_meetings(id) ON DELETE CASCADE,
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 status text NOT NULL,
 reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT club_meeting_rsvps_key UNIQUE (meeting_id, user_id),
 CONSTRAINT club_meeting_rsvps_status_check CHECK (status IN ('going', 'maybe', 'not_going')),
 CONSTRAINT club_meeting_rsvps_reason_limit CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 280)
);
CREATE INDEX IF NOT EXISTS club_meeting_rsvps_meeting_status ON public.club_meeting_rsvps (meeting_id, status);
CREATE INDEX IF NOT EXISTS club_meeting_rsvps_club ON public.club_meeting_rsvps (club_id);
CREATE INDEX IF NOT EXISTS club_meeting_rsvps_user ON public.club_meeting_rsvps (user_id, meeting_id);

CREATE TABLE IF NOT EXISTS public.meeting_reminders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 meeting_id uuid NOT NULL REFERENCES public.club_meetings(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL,
 due_at timestamptz NOT NULL,
 claimed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT meeting_reminders_kind_check CHECK (kind IN ('rsvp_7d', 'rsvp_3d', 'rsvp_1d', 'maybe_2d', 'going_3h')),
 CONSTRAINT meeting_reminders_key UNIQUE (meeting_id, user_id, kind)
);
CREATE INDEX IF NOT EXISTS meeting_reminders_due ON public.meeting_reminders (due_at) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS meeting_reminders_user ON public.meeting_reminders (user_id);

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['club_meetings', 'club_meeting_options', 'club_meeting_option_votes', 'club_meeting_rsvps', 'meeting_reminders'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('DROP POLICY IF EXISTS session_assurance ON public.%I', t);
  EXECUTE format('CREATE POLICY session_assurance ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()))', t);
  EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
  IF t <> 'meeting_reminders' THEN
   EXECUTE format('DROP POLICY IF EXISTS club_read ON public.%I', t);
   EXECUTE format('CREATE POLICY club_read ON public.%I FOR SELECT TO authenticated USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]))', t);
   EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END IF;
 END LOOP;
END $$;

-- "Encontro de <jogo do ciclo>" when the meeting has no title of its own.
CREATE OR REPLACE FUNCTION public.meeting_label(target public.club_meetings) RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
 SELECT coalesce(
  nullif(btrim(target.title), ''),
  (SELECT 'Encontro de ' || g.title FROM club_cycles c JOIN games g ON g.id = c.game_id WHERE c.id = target.cycle_id),
  'Encontro do clube');
$$;

-- Recomputes the unclaimed reminders of a meeting (for one person or everyone).
CREATE OR REPLACE FUNCTION public.refresh_meeting_reminders(target_meeting uuid, target_user uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings;
BEGIN
 SELECT * INTO m FROM club_meetings WHERE id = target_meeting;
 DELETE FROM meeting_reminders r
 WHERE r.meeting_id = target_meeting AND r.claimed_at IS NULL AND (target_user IS NULL OR r.user_id = target_user);
 IF m.id IS NULL OR m.status <> 'scheduled' OR m.starts_at IS NULL OR m.starts_at <= now() THEN RETURN; END IF;
 INSERT INTO meeting_reminders (meeting_id, user_id, kind, due_at)
 SELECT m.id, mem.user_id, k.kind, m.starts_at - k.lead
 FROM club_memberships mem
 LEFT JOIN club_meeting_rsvps r ON r.meeting_id = m.id AND r.user_id = mem.user_id
 JOIN (VALUES ('rsvp_7d', interval '7 days', NULL), ('rsvp_3d', interval '3 days', NULL), ('rsvp_1d', interval '1 day', NULL),
              ('maybe_2d', interval '2 days', 'maybe'), ('going_3h', interval '3 hours', 'going')) AS k(kind, lead, answer)
   ON k.answer IS NOT DISTINCT FROM r.status
 WHERE mem.club_id = m.club_id AND mem.status = 'active'
   AND (target_user IS NULL OR mem.user_id = target_user)
   AND m.starts_at - k.lead > now()
 ON CONFLICT (meeting_id, user_id, kind) DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public.sync_meeting_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE item record;
BEGIN
 IF TG_TABLE_NAME = 'club_meetings' THEN
  -- A new date starts a new round: reminders already sent for the old date may be sent again.
  IF TG_OP = 'UPDATE' AND NEW.starts_at IS DISTINCT FROM OLD.starts_at THEN
   DELETE FROM meeting_reminders WHERE meeting_id = NEW.id;
  END IF;
  PERFORM refresh_meeting_reminders(NEW.id);
 ELSIF TG_TABLE_NAME = 'club_meeting_rsvps' THEN
  IF TG_OP = 'DELETE' THEN PERFORM refresh_meeting_reminders(OLD.meeting_id, OLD.user_id);
  ELSE PERFORM refresh_meeting_reminders(NEW.meeting_id, NEW.user_id); END IF;
 ELSIF TG_TABLE_NAME = 'club_memberships' THEN
  FOR item IN SELECT m.id FROM club_meetings m WHERE m.club_id = NEW.club_id AND m.status = 'scheduled' AND m.starts_at > now() LOOP
   PERFORM refresh_meeting_reminders(item.id, NEW.user_id);
  END LOOP;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_meeting_reminders ON public.club_meetings;
CREATE TRIGGER sync_meeting_reminders AFTER INSERT OR UPDATE OF status, starts_at ON public.club_meetings
  FOR EACH ROW EXECUTE FUNCTION public.sync_meeting_reminders();
DROP TRIGGER IF EXISTS sync_meeting_reminders ON public.club_meeting_rsvps;
CREATE TRIGGER sync_meeting_reminders AFTER INSERT OR UPDATE OF status OR DELETE ON public.club_meeting_rsvps
  FOR EACH ROW EXECUTE FUNCTION public.sync_meeting_reminders();
DROP TRIGGER IF EXISTS sync_meeting_reminders ON public.club_memberships;
CREATE TRIGGER sync_meeting_reminders AFTER INSERT OR UPDATE OF status ON public.club_memberships
  FOR EACH ROW EXECUTE FUNCTION public.sync_meeting_reminders();

-- One notification about a meeting for the given people. The actor is the session user (NULL
-- for the worker). push_recipients NULL = push to everyone notified.
CREATE OR REPLACE FUNCTION public.notify_meeting(
  m public.club_meetings, target_kind text, recipients uuid[], push_recipients uuid[] DEFAULT NULL,
  extra jsonb DEFAULT '{}'::jsonb, target_dedupe text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE club clubs; zone text; label text := meeting_label(m); moment text; actor_name text; title text; body text;
BEGIN
 SELECT c.* INTO club FROM clubs c WHERE c.id = m.club_id;
 SELECT s.timezone INTO zone FROM club_settings s WHERE s.club_id = m.club_id;
 moment = CASE WHEN m.starts_at IS NULL THEN NULL
   ELSE to_char(m.starts_at AT TIME ZONE coalesce(zone, 'America/Fortaleza'), 'DD/MM "às" HH24:MI') END;
 SELECT coalesce(nullif(btrim(p.name), ''), 'Alguém') INTO actor_name FROM profiles p WHERE p.id = auth.uid();
 title = CASE target_kind
   WHEN 'meeting_proposed' THEN coalesce(actor_name, 'Alguém') || ' propôs um encontro'
   WHEN 'meeting_created' THEN 'Novo encontro em planejamento'
   WHEN 'meeting_scheduled' THEN 'Encontro marcado'
   WHEN 'meeting_changed' THEN 'Encontro alterado'
   WHEN 'meeting_cancelled' THEN 'Encontro cancelado'
   WHEN 'meeting_rsvp_reminder' THEN 'Você vai ao encontro?'
   ELSE 'O encontro é daqui a pouco' END || ' · ' || club.name;
 body = CASE target_kind
   WHEN 'meeting_proposed' THEN label || '. Aprove ou recuse a proposta.'
   WHEN 'meeting_created' THEN label || '. Sugira datas e lugares.'
   WHEN 'meeting_scheduled' THEN label || coalesce(' — ' || moment, '') || '. Você vai?'
   WHEN 'meeting_changed' THEN label || coalesce(' — agora ' || moment, '') || '.'
   WHEN 'meeting_cancelled' THEN label || coalesce(' (' || moment || ')', '') || ' foi cancelado.'
   WHEN 'meeting_rsvp_reminder' THEN label || coalesce(' é em ' || moment, '') || '. Responda se você vai.'
   ELSE label || coalesce(' começa em ' || moment, '') || '.' END;
 RETURN notify_users(recipients, m.club_id, target_kind, auth.uid(),
  jsonb_build_object('meeting_id', m.id, 'title', label, 'status', m.status, 'starts_at', m.starts_at, 'mode', m.mode,
    'location_name', m.location_name, 'club_name', club.name, 'club_slug', club.slug, 'actor_name', actor_name) || coalesce(extra, '{}'::jsonb),
  '/c/' || club.slug || '/encontros/' || m.id, title, body, target_dedupe, push_recipients);
END $$;

CREATE OR REPLACE FUNCTION public.club_member_ids(target_club uuid, roles text[] DEFAULT NULL) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(m.user_id), '{}'::uuid[]) FROM club_memberships m
 WHERE m.club_id = target_club AND m.status = 'active' AND (roles IS NULL OR m.role = ANY (roles));
$$;

-- Loads and locks a meeting for an action; refuses anyone who is not an active member of its club.
CREATE OR REPLACE FUNCTION public.meeting_for_update(target_meeting uuid) RETURNS public.club_meetings
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings;
BEGIN
 SELECT x.* INTO m FROM club_meetings x WHERE x.id = target_meeting FOR UPDATE;
 IF m.id IS NULL OR club_role(m.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 IF NOT consume_request_limit('meeting') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas ações em pouco tempo. Aguarde um minuto.';
 END IF;
 RETURN m;
END $$;

-- Admin/owner: creates a meeting in 'planning', or directly 'scheduled' when meeting_starts_at is
-- given. Member: creates a proposal ('proposed'); a given date/place become its first suggestions.
CREATE OR REPLACE FUNCTION public.create_club_meeting(
  target_club uuid, meeting_title text DEFAULT NULL, meeting_mode text DEFAULT 'in_person', meeting_notes text DEFAULT NULL,
  meeting_starts_at timestamptz DEFAULT NULL, place_name text DEFAULT NULL, place_url text DEFAULT NULL, target_cycle uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor text := club_role(target_club); manager boolean; m club_meetings; cycle uuid; opt uuid;
 clean_place text := nullif(btrim(place_name), ''); clean_url text := nullif(btrim(place_url), '');
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 manager = actor IN ('owner', 'admin');
 IF meeting_mode IS NULL OR meeting_mode NOT IN ('in_person', 'online') THEN
  RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Escolha presencial ou online.';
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
 IF target_cycle IS NOT NULL THEN
  SELECT c.id INTO cycle FROM club_cycles c WHERE c.id = target_cycle AND c.club_id = target_club;
  IF cycle IS NULL THEN RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Ciclo inválido para este clube.'; END IF;
 ELSE
  SELECT c.id INTO cycle FROM club_cycles c WHERE c.club_id = target_club AND c.status = 'active';
 END IF;
 INSERT INTO club_meetings (club_id, cycle_id, title, status, mode, starts_at, location_name, location_url, notes, created_by, decided_by, decided_at)
 VALUES (target_club, cycle, nullif(btrim(meeting_title), ''),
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
 VALUES (m.club_id, auth.uid(), 'meeting.create', jsonb_build_object('meeting_id', m.id, 'status', m.status));
 IF m.status = 'proposed' THEN
  PERFORM notify_meeting(m, 'meeting_proposed', club_member_ids(m.club_id, ARRAY['owner', 'admin']), NULL, '{}'::jsonb, 'meeting-proposed:' || m.id);
 ELSIF m.status = 'scheduled' THEN
  PERFORM notify_meeting(m, 'meeting_scheduled', club_member_ids(m.club_id), NULL, '{}'::jsonb, 'meeting-scheduled:' || m.id);
 ELSE
  PERFORM notify_meeting(m, 'meeting_created', club_member_ids(m.club_id), NULL, '{}'::jsonb, 'meeting-created:' || m.id);
 END IF;
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

-- Admin/owner approves a member's proposal: proposed -> planning.
CREATE OR REPLACE FUNCTION public.approve_club_meeting(target_meeting uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text;
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 IF actor NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
 IF m.status <> 'proposed' THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Só propostas pendentes podem ser aprovadas.';
 END IF;
 UPDATE club_meetings x SET status = 'planning', updated_at = now() WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.approve', jsonb_build_object('meeting_id', m.id));
 PERFORM notify_meeting(m, 'meeting_created', club_member_ids(m.club_id), NULL, '{}'::jsonb, 'meeting-created:' || m.id);
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

-- Any member suggests a date/time or a place while the meeting is proposed/planning. The
-- suggester is counted as available ("posso"). Suggesting an existing date returns that option.
CREATE OR REPLACE FUNCTION public.add_meeting_option(
  target_meeting uuid, option_kind text, option_starts_at timestamptz DEFAULT NULL, place_name text DEFAULT NULL, place_url text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text; o club_meeting_options;
 clean_place text := nullif(btrim(place_name), ''); clean_url text := nullif(btrim(place_url), '');
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 IF m.status NOT IN ('proposed', 'planning') THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Este encontro não está mais recebendo sugestões.';
 END IF;
 IF option_kind = 'time' THEN
  IF option_starts_at IS NULL THEN RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Informe a data e a hora.'; END IF;
  IF option_starts_at <= now() THEN RAISE EXCEPTION 'meeting_time_past' USING ERRCODE = 'P0001', HINT = 'Escolha uma data no futuro.'; END IF;
  SELECT x.* INTO o FROM club_meeting_options x WHERE x.meeting_id = m.id AND x.kind = 'time' AND x.starts_at = option_starts_at;
 ELSIF option_kind = 'place' THEN
  IF clean_place IS NULL AND clean_url IS NULL THEN
   RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Informe o nome do lugar ou um link.';
  END IF;
 ELSE
  RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Sugestão inválida.';
 END IF;
 IF o.id IS NULL THEN
  IF (SELECT count(*) FROM club_meeting_options x WHERE x.meeting_id = m.id AND x.kind = option_kind) >= 20 THEN
   RAISE EXCEPTION 'meeting_option_limit' USING ERRCODE = 'P0001', HINT = 'Este encontro já tem 20 sugestões desse tipo.';
  END IF;
  INSERT INTO club_meeting_options (meeting_id, club_id, kind, starts_at, location_name, location_url, proposed_by)
  VALUES (m.id, m.club_id, option_kind, CASE WHEN option_kind = 'time' THEN option_starts_at END,
   CASE WHEN option_kind = 'place' THEN clean_place END, CASE WHEN option_kind = 'place' THEN clean_url END, auth.uid())
  RETURNING * INTO o;
 END IF;
 INSERT INTO club_meeting_option_votes (option_id, meeting_id, club_id, user_id)
 VALUES (o.id, m.id, m.club_id, auth.uid()) ON CONFLICT (option_id, user_id) DO NOTHING;
 UPDATE club_meetings x SET updated_at = now() WHERE x.id = m.id;
 RETURN to_jsonb(o);
END $$;

-- The suggester or an admin removes a suggestion (and its votes) while still planning.
CREATE OR REPLACE FUNCTION public.remove_meeting_option(target_option uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text; o club_meeting_options;
BEGIN
 SELECT x.* INTO o FROM club_meeting_options x WHERE x.id = target_option;
 m = meeting_for_update(o.meeting_id);
 actor = club_role(m.club_id);
 IF actor NOT IN ('owner', 'admin') AND o.proposed_by IS DISTINCT FROM auth.uid() THEN
  RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501';
 END IF;
 IF m.status NOT IN ('proposed', 'planning') THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Este encontro não está mais em planejamento.';
 END IF;
 DELETE FROM club_meeting_options x WHERE x.id = o.id;
 UPDATE club_meetings x SET updated_at = now() WHERE x.id = m.id;
END $$;

-- "Posso" on a suggestion (available = true) or taking it back (false). Returns the new state.
CREATE OR REPLACE FUNCTION public.set_meeting_option_vote(target_option uuid, available boolean DEFAULT true) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text; o club_meeting_options;
BEGIN
 SELECT x.* INTO o FROM club_meeting_options x WHERE x.id = target_option;
 m = meeting_for_update(o.meeting_id);
 actor = club_role(m.club_id);
 IF m.status NOT IN ('proposed', 'planning') THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'A enquete deste encontro já foi encerrada.';
 END IF;
 IF coalesce(available, true) THEN
  INSERT INTO club_meeting_option_votes (option_id, meeting_id, club_id, user_id)
  VALUES (o.id, m.id, m.club_id, auth.uid()) ON CONFLICT (option_id, user_id) DO NOTHING;
 ELSE
  DELETE FROM club_meeting_option_votes v WHERE v.option_id = o.id AND v.user_id = auth.uid();
 END IF;
 UPDATE club_meetings x SET updated_at = now() WHERE x.id = m.id;
 RETURN coalesce(available, true);
END $$;

-- Admin/owner decides: picks suggestions and/or types the date and place. The meeting becomes
-- 'scheduled' and every member is notified.
CREATE OR REPLACE FUNCTION public.decide_club_meeting(
  target_meeting uuid, time_option uuid DEFAULT NULL, place_option uuid DEFAULT NULL,
  meeting_starts_at timestamptz DEFAULT NULL, place_name text DEFAULT NULL, place_url text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text; o club_meeting_options; moment timestamptz; spot text; link text;
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 IF actor NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
 IF m.status NOT IN ('proposed', 'planning') THEN
  RAISE EXCEPTION 'meeting_invalid_state' USING ERRCODE = 'P0001', HINT = 'Este encontro já foi decidido. Para mudar a data ou o lugar, edite o encontro.';
 END IF;
 moment = coalesce(meeting_starts_at, m.starts_at); spot = m.location_name; link = m.location_url;
 IF time_option IS NOT NULL THEN
  SELECT x.* INTO o FROM club_meeting_options x WHERE x.id = time_option AND x.meeting_id = m.id AND x.kind = 'time';
  IF o.id IS NULL THEN RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Sugestão de data inválida.'; END IF;
  moment = o.starts_at;
 END IF;
 IF place_option IS NOT NULL THEN
  SELECT x.* INTO o FROM club_meeting_options x WHERE x.id = place_option AND x.meeting_id = m.id AND x.kind = 'place';
  IF o.id IS NULL THEN RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Sugestão de lugar inválida.'; END IF;
  spot = o.location_name; link = o.location_url;
 ELSIF place_name IS NOT NULL OR place_url IS NOT NULL THEN
  spot = nullif(btrim(place_name), ''); link = nullif(btrim(place_url), '');
 END IF;
 IF moment IS NULL THEN RAISE EXCEPTION 'meeting_time_required' USING ERRCODE = 'P0001', HINT = 'Escolha a data e a hora do encontro.'; END IF;
 IF moment <= now() THEN RAISE EXCEPTION 'meeting_time_past' USING ERRCODE = 'P0001', HINT = 'Escolha uma data no futuro.'; END IF;
 UPDATE club_meetings x
 SET status = 'scheduled', starts_at = moment, location_name = spot, location_url = link,
     decided_by = auth.uid(), decided_at = now(), updated_at = now()
 WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.decide', jsonb_build_object('meeting_id', m.id, 'starts_at', m.starts_at,
   'time_option', time_option, 'place_option', place_option));
 PERFORM notify_meeting(m, 'meeting_scheduled', club_member_ids(m.club_id), NULL, '{}'::jsonb, 'meeting-scheduled:' || m.id);
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

-- changes: any of title, mode, notes, starts_at, location_name, location_url (null clears).
-- Admin/owner; the proposer may edit title/mode/notes while the proposal is pending. Changing
-- the date, place or mode of a scheduled meeting sets changed_at and notifies every member.
CREATE OR REPLACE FUNCTION public.update_club_meeting(target_meeting uuid, changes jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; before club_meetings; actor text; manager boolean; changed text[] := '{}'; moment timestamptz;
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 before = m;
 manager = actor IN ('owner', 'admin');
 IF changes IS NULL OR jsonb_typeof(changes) <> 'object'
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(changes) k WHERE k NOT IN ('title', 'mode', 'notes', 'starts_at', 'location_name', 'location_url')) THEN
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
     starts_at = m.starts_at, updated_at = now(),
     changed_at = CASE WHEN before.status = 'scheduled' AND cardinality(changed) > 0 THEN now() ELSE x.changed_at END
 WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.update', jsonb_build_object('meeting_id', m.id, 'changed', changed,
   'before', jsonb_build_object('starts_at', before.starts_at, 'location_name', before.location_name, 'location_url', before.location_url, 'mode', before.mode)));
 IF before.status = 'scheduled' AND cardinality(changed) > 0 THEN
  PERFORM notify_meeting(m, 'meeting_changed', club_member_ids(m.club_id), NULL,
   jsonb_build_object('changed', changed, 'previous_starts_at', before.starts_at, 'previous_location_name', before.location_name));
 END IF;
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

-- Admin/owner cancels; the proposer may withdraw a pending proposal. Everyone in the club gets
-- the in-app notice of a cancelled planning/scheduled meeting; push goes to the people who had
-- answered (RSVP) or taken part in the poll.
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
 UPDATE club_meetings x SET status = 'cancelled', cancelled_at = now(), cancel_reason = nullif(btrim(reason), ''), updated_at = now()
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

-- Admin/owner marks a scheduled meeting as held, once its date has come.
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
 UPDATE club_meetings x SET status = 'done', completed_at = now(), updated_at = now() WHERE x.id = m.id RETURNING * INTO m;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (m.club_id, auth.uid(), 'meeting.done', jsonb_build_object('meeting_id', m.id));
 RETURN to_jsonb(m) || jsonb_build_object('label', meeting_label(m));
END $$;

-- rsvp_status: 'going' | 'maybe' | 'not_going', or NULL to clear the answer. rsvp_reason is
-- optional (up to 280 characters). Returns the saved answer or NULL.
CREATE OR REPLACE FUNCTION public.set_meeting_rsvp(target_meeting uuid, rsvp_status text, rsvp_reason text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings; actor text; saved club_meeting_rsvps;
BEGIN
 m = meeting_for_update(target_meeting);
 actor = club_role(m.club_id);
 IF m.status <> 'scheduled' THEN
  RAISE EXCEPTION 'meeting_not_scheduled' USING ERRCODE = 'P0001', HINT = 'A presença só pode ser respondida em encontros marcados.';
 END IF;
 IF rsvp_status IS NULL THEN
  DELETE FROM club_meeting_rsvps r WHERE r.meeting_id = m.id AND r.user_id = auth.uid();
 ELSIF rsvp_status IN ('going', 'maybe', 'not_going') THEN
  INSERT INTO club_meeting_rsvps (meeting_id, club_id, user_id, status, reason)
  VALUES (m.id, m.club_id, auth.uid(), rsvp_status, nullif(btrim(rsvp_reason), ''))
  ON CONFLICT (meeting_id, user_id) DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, updated_at = now()
  RETURNING * INTO saved;
 ELSE
  RAISE EXCEPTION 'meeting_invalid' USING ERRCODE = 'P0001', HINT = 'Resposta inválida.';
 END IF;
 UPDATE club_meetings x SET updated_at = now() WHERE x.id = m.id;
 RETURN CASE WHEN saved.id IS NULL THEN NULL ELSE to_jsonb(saved) END;
END $$;

-- Worker (service role): turns due reminders into notifications and push jobs. Returns how many
-- notifications were created. as_of is the worker's "now" (tests pass other moments).
CREATE OR REPLACE FUNCTION public.claim_due_meeting_reminders(as_of timestamptz DEFAULT now(), target_limit integer DEFAULT 500) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE item record; m club_meetings; total integer := 0;
BEGIN
 FOR item IN
  WITH due AS (
   SELECT r.id FROM meeting_reminders r
   WHERE r.claimed_at IS NULL AND r.due_at <= as_of
   ORDER BY r.due_at LIMIT greatest(1, least(coalesce(target_limit, 500), 2000))
   FOR UPDATE SKIP LOCKED
  ), claimed AS (
   UPDATE meeting_reminders r SET claimed_at = as_of FROM due WHERE r.id = due.id
   RETURNING r.meeting_id, r.user_id, r.kind, r.due_at
  )
  SELECT DISTINCT ON (c.meeting_id, c.user_id) c.meeting_id, c.user_id, c.kind, rs.status AS answer
  FROM claimed c
  JOIN club_meetings x ON x.id = c.meeting_id AND x.status = 'scheduled' AND x.starts_at > as_of
  JOIN clubs cl ON cl.id = x.club_id AND cl.archived_at IS NULL
  JOIN club_memberships mem ON mem.club_id = x.club_id AND mem.user_id = c.user_id AND mem.status = 'active'
  LEFT JOIN club_meeting_rsvps rs ON rs.meeting_id = x.id AND rs.user_id = c.user_id
  ORDER BY c.meeting_id, c.user_id, c.due_at DESC
 LOOP
  -- The answer may have changed between scheduling and now; only send what still applies.
  IF (item.kind LIKE 'rsvp\_%' AND item.answer IS NULL) OR (item.kind = 'maybe_2d' AND item.answer = 'maybe')
     OR (item.kind = 'going_3h' AND item.answer = 'going') THEN
   SELECT x.* INTO m FROM club_meetings x WHERE x.id = item.meeting_id;
   total = total + notify_meeting(m,
    CASE WHEN item.kind = 'going_3h' THEN 'meeting_reminder' ELSE 'meeting_rsvp_reminder' END,
    ARRAY[item.user_id], NULL, jsonb_build_object('reminder', item.kind),
    'meeting-reminder:' || m.id || ':' || item.kind || ':' || extract(epoch FROM m.starts_at)::bigint);
  END IF;
 END LOOP;
 RETURN total;
END $$;

-- Everything the meeting screen needs in one call. SECURITY INVOKER: the same RLS as the tables
-- (a non-member gets NULL). People appear once in "members" (active members of the club).
CREATE OR REPLACE FUNCTION public.club_meeting_detail(target_meeting uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); m club_meetings;
BEGIN
 SELECT x.* INTO m FROM club_meetings x WHERE x.id = target_meeting;
 IF m.id IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object(
  'meeting', to_jsonb(m) || jsonb_build_object('label', meeting_label(m)),
  'my_role', (SELECT mem.role FROM club_memberships mem WHERE mem.club_id = m.club_id AND mem.user_id = me AND mem.status = 'active'),
  'options', (
   SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'starts_at', o.starts_at, 'location_name', o.location_name,
     'location_url', o.location_url, 'proposed_by', o.proposed_by, 'created_at', o.created_at,
     'votes', coalesce(cardinality(v.ids), 0), 'voter_ids', coalesce(to_jsonb(v.ids), '[]'::jsonb), 'mine', coalesce(me = ANY (v.ids), false))
     ORDER BY o.kind DESC, o.starts_at, o.created_at), '[]'::jsonb)
   FROM club_meeting_options o
   LEFT JOIN LATERAL (SELECT array_agg(ov.user_id ORDER BY ov.created_at) AS ids FROM club_meeting_option_votes ov WHERE ov.option_id = o.id) v ON true
   WHERE o.meeting_id = m.id),
  'rsvps', (
   SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'status', r.status, 'reason', r.reason, 'updated_at', r.updated_at)
     ORDER BY array_position(ARRAY['going', 'maybe', 'not_going'], r.status), r.updated_at), '[]'::jsonb)
   FROM club_meeting_rsvps r WHERE r.meeting_id = m.id),
  'my_rsvp', (SELECT jsonb_build_object('status', r.status, 'reason', r.reason, 'updated_at', r.updated_at)
              FROM club_meeting_rsvps r WHERE r.meeting_id = m.id AND r.user_id = me),
  'counts', (
   SELECT jsonb_build_object(
    'going', count(*) FILTER (WHERE r.status = 'going'), 'maybe', count(*) FILTER (WHERE r.status = 'maybe'),
    'not_going', count(*) FILTER (WHERE r.status = 'not_going'), 'pending', count(*) FILTER (WHERE r.status IS NULL), 'members', count(*))
   FROM club_memberships mem LEFT JOIN club_meeting_rsvps r ON r.meeting_id = m.id AND r.user_id = mem.user_id
   WHERE mem.club_id = m.club_id AND mem.status = 'active'),
  'members', (
   SELECT coalesce(jsonb_agg(jsonb_build_object('id', mem.user_id, 'role', mem.role, 'name', coalesce(p.name, 'Membro'),
     'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop) ORDER BY p.name, mem.user_id), '[]'::jsonb)
   FROM club_memberships mem LEFT JOIN profiles p ON p.id = mem.user_id
   WHERE mem.club_id = m.club_id AND mem.status = 'active'));
END $$;

-- The club's meetings for the hub card and the list screen: open ones first (scheduled by date,
-- then planning and proposals, newest first); with include_history also the last 50 done or
-- cancelled. Each item is the meeting row plus label, RSVP counts, the caller's answer and
-- the number of suggestions. SECURITY INVOKER (RLS).
CREATE OR REPLACE FUNCTION public.club_meetings_overview(target_club uuid, include_history boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(s.meeting) || jsonb_build_object(
   'label', public.meeting_label(s.meeting),
   'counts', (SELECT jsonb_build_object('going', count(*) FILTER (WHERE r.status = 'going'), 'maybe', count(*) FILTER (WHERE r.status = 'maybe'),
                'not_going', count(*) FILTER (WHERE r.status = 'not_going')) FROM club_meeting_rsvps r WHERE r.meeting_id = (s.meeting).id),
   'my_rsvp', (SELECT r.status FROM club_meeting_rsvps r WHERE r.meeting_id = (s.meeting).id AND r.user_id = auth.uid()),
   'option_count', (SELECT count(*) FROM club_meeting_options o WHERE o.meeting_id = (s.meeting).id),
   'my_vote_count', (SELECT count(*) FROM club_meeting_option_votes v WHERE v.meeting_id = (s.meeting).id AND v.user_id = auth.uid()))
   ORDER BY s.bucket, s.sort_asc, s.sort_desc DESC), '[]'::jsonb)
 FROM (
  SELECT x AS meeting,
   CASE x.status WHEN 'scheduled' THEN 0 WHEN 'planning' THEN 1 ELSE 2 END AS bucket,
   CASE WHEN x.status = 'scheduled' THEN x.starts_at END AS sort_asc,
   coalesce(x.starts_at, x.created_at) AS sort_desc
  FROM club_meetings x
  WHERE x.club_id = target_club AND x.status IN ('proposed', 'planning', 'scheduled')
  UNION ALL
  (SELECT x, 3, NULL::timestamptz, coalesce(x.starts_at, x.created_at)
   FROM club_meetings x
   WHERE include_history AND x.club_id = target_club AND x.status IN ('done', 'cancelled')
   ORDER BY coalesce(x.starts_at, x.created_at) DESC LIMIT 50)
 ) s;
$$;

REVOKE ALL ON FUNCTION public.meeting_label(public.club_meetings) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.refresh_meeting_reminders(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_meeting_reminders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_meeting(public.club_meetings, text, uuid[], uuid[], jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.club_member_ids(uuid, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.meeting_for_update(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_due_meeting_reminders(timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meeting_label(public.club_meetings) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_due_meeting_reminders(timestamptz, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_meeting_reminders(uuid, uuid) TO service_role;
DO $$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'create_club_meeting(uuid, text, text, text, timestamptz, text, text, uuid)', 'approve_club_meeting(uuid)',
  'add_meeting_option(uuid, text, timestamptz, text, text)', 'remove_meeting_option(uuid)',
  'set_meeting_option_vote(uuid, boolean)', 'decide_club_meeting(uuid, uuid, uuid, timestamptz, text, text)',
  'update_club_meeting(uuid, jsonb)', 'cancel_club_meeting(uuid, text)', 'complete_club_meeting(uuid)',
  'set_meeting_rsvp(uuid, text, text)', 'club_meeting_detail(uuid)', 'club_meetings_overview(uuid, boolean)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
 END LOOP;
END $$;

COMMIT;

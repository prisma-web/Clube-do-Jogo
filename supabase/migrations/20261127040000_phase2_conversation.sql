-- Phase 2 conversation (docs/product-direction.md §5, §9): threads, @mentions, per-thread
-- notification level, and the notifications for messages and new cycles.
--
-- Where messages live
--   meeting threads  -> club_messages (new; replies, mentions, soft delete) + club_message_reactions
--   cycle thread     -> club_comments + comment_reactions, unchanged tables
-- club_comments stays the cycle conversation because the deployed web and the Expo app read,
-- write and subscribe to it directly, with its own triggers (cycle binding, rate limit,
-- contribution safety on undo). Moving or mirroring those rows would put live data and two
-- released clients at risk for no user-visible gain. Instead club_comments gains
-- mentioned_user_ids and the same notification trigger as club_messages, and the thread RPCs
-- below give the new UI one contract for both kinds:
--   thread_kind 'cycle'   thread_id = club_cycles.id
--   thread_kind 'meeting' thread_id = club_meetings.id
-- club_messages accepts thread_kind 'cycle' in its CHECK so the cycle thread can move there in a
-- later, staged migration; nothing writes such rows today.
-- Differences that remain between the kinds: deleting a cycle message removes the row and its
-- replies (as the current clients do); deleting a meeting message is a soft delete (deleted_at
-- set, body emptied).
--
-- Mentions: body markup is @[Name](user uuid). A BEFORE trigger on both tables keeps
-- mentioned_user_ids = (ids sent by the client + ids in the markup) that are active members of
-- the club, without the author, at most 20. Everything else is stripped.
--
-- Notification level per thread (thread_notification_prefs, default from
-- club_settings.default_thread_level, itself 'replies'):
--   all       every message          replies   replies to me and mentions (default)
--   mentions  only mentions          muted     nothing
-- The cycle thread's choice is copied to the next cycle when it starts.
-- AFTER INSERT on both tables creates message_mention / message_reply / message_new
-- notifications (with push) for the active members the level allows, never for the author nor
-- for people who blocked the author. Push text never carries the message.
--
-- Stable errors (ERRCODE P0001): message_invalid (empty, over 4,000 characters, unknown thread
-- kind or level), message_parent_invalid, message_not_found, cycle_closed (cycle thread of a
-- cycle that is not open), reaction_limit_reached (10 different emojis on one message),
-- rate_limited. 42501 'Membership required' / 'Action not permitted'.
-- Named limits: club_messages_body_limit, club_message_reactions_emoji_limit.
BEGIN;

ALTER TABLE public.club_settings ADD COLUMN IF NOT EXISTS default_thread_level text NOT NULL DEFAULT 'replies';
ALTER TABLE public.club_settings DROP CONSTRAINT IF EXISTS club_settings_default_thread_level_check;
ALTER TABLE public.club_settings ADD CONSTRAINT club_settings_default_thread_level_check
  CHECK (default_thread_level IN ('all', 'replies', 'mentions', 'muted'));

ALTER TABLE public.club_comments ADD COLUMN IF NOT EXISTS mentioned_user_ids uuid[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS club_comments_cycle_created_idx ON public.club_comments (cycle_id, created_at DESC) WHERE cycle_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.club_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 thread_kind text NOT NULL,
 thread_id uuid NOT NULL,
 parent_id uuid REFERENCES public.club_messages(id) ON DELETE SET NULL,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 body text NOT NULL,
 mentioned_user_ids uuid[] NOT NULL DEFAULT '{}',
 edited_at timestamptz,
 deleted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT club_messages_thread_kind_check CHECK (thread_kind IN ('cycle', 'meeting')),
 CONSTRAINT club_messages_body_limit CHECK (char_length(body) <= 4000 AND (deleted_at IS NOT NULL OR char_length(btrim(body)) >= 1)),
 CONSTRAINT club_messages_mentions_limit CHECK (cardinality(mentioned_user_ids) <= 20)
);
CREATE INDEX IF NOT EXISTS club_messages_thread ON public.club_messages (thread_kind, thread_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS club_messages_club ON public.club_messages (club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS club_messages_parent ON public.club_messages (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_messages_user ON public.club_messages (user_id);

CREATE TABLE IF NOT EXISTS public.club_message_reactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 message_id uuid NOT NULL REFERENCES public.club_messages(id) ON DELETE CASCADE,
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 emoji text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT club_message_reactions_key UNIQUE (message_id, user_id, emoji),
 CONSTRAINT club_message_reactions_emoji_limit CHECK (char_length(emoji) BETWEEN 1 AND 32)
);
CREATE INDEX IF NOT EXISTS club_message_reactions_club ON public.club_message_reactions (club_id);
CREATE INDEX IF NOT EXISTS club_message_reactions_user ON public.club_message_reactions (user_id);

CREATE TABLE IF NOT EXISTS public.thread_notification_prefs (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 club_id uuid NOT NULL REFERENCES public.clubs(id),
 thread_kind text NOT NULL,
 thread_id uuid NOT NULL,
 level text NOT NULL DEFAULT 'replies',
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, club_id, thread_kind, thread_id),
 CONSTRAINT thread_notification_prefs_kind_check CHECK (thread_kind IN ('cycle', 'meeting')),
 CONSTRAINT thread_notification_prefs_level_check CHECK (level IN ('all', 'replies', 'mentions', 'muted'))
);
-- The notification trigger looks prefs up by thread.
CREATE INDEX IF NOT EXISTS thread_notification_prefs_thread ON public.thread_notification_prefs (thread_kind, thread_id);

-- Removing a message removes the notifications that point at it.
CREATE INDEX IF NOT EXISTS user_notifications_message ON public.user_notifications ((payload->>'message_id'))
  WHERE kind IN ('message_reply', 'message_mention', 'message_new');

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['club_messages', 'club_message_reactions', 'thread_notification_prefs'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('DROP POLICY IF EXISTS session_assurance ON public.%I', t);
  EXECUTE format('CREATE POLICY session_assurance ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()))', t);
  EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
 END LOOP;
END $$;
-- Same visibility as club_comments: members of the club, minus authors the reader blocked.
DROP POLICY IF EXISTS club_read ON public.club_messages;
CREATE POLICY club_read ON public.club_messages FOR SELECT TO authenticated USING (
  club_id = ANY ((SELECT public.my_club_ids())::uuid[])
  AND NOT EXISTS (SELECT 1 FROM public.user_blocks b
                  WHERE b.user_id = (SELECT auth.uid()) AND b.blocked_user_id = club_messages.user_id));
DROP POLICY IF EXISTS club_read ON public.club_message_reactions;
CREATE POLICY club_read ON public.club_message_reactions FOR SELECT TO authenticated
  USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
DROP POLICY IF EXISTS prefs_read_own ON public.thread_notification_prefs;
CREATE POLICY prefs_read_own ON public.thread_notification_prefs FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Keeps mentioned_user_ids to active members of the club (see header).
CREATE OR REPLACE FUNCTION public.sanitize_message_mentions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE kept uuid[];
BEGIN
 SELECT coalesce(array_agg(c.id ORDER BY c.id), '{}'::uuid[]) INTO kept
 FROM (
  SELECT DISTINCT x.id FROM (
   SELECT unnest(coalesce(NEW.mentioned_user_ids, '{}'::uuid[])) AS id
   UNION ALL
   SELECT (regexp_matches(NEW.body,
     '@\[[^\]\n]{1,100}\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)', 'g'))[1]::uuid
  ) x
  JOIN club_memberships m ON m.club_id = NEW.club_id AND m.user_id = x.id AND m.status = 'active'
  WHERE x.id <> NEW.user_id
  LIMIT 20
 ) c;
 NEW.mentioned_user_ids = kept;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sanitize_message_mentions ON public.club_messages;
CREATE TRIGGER sanitize_message_mentions BEFORE INSERT OR UPDATE OF body, mentioned_user_ids ON public.club_messages
  FOR EACH ROW EXECUTE FUNCTION public.sanitize_message_mentions();
DROP TRIGGER IF EXISTS sanitize_message_mentions ON public.club_comments;
CREATE TRIGGER sanitize_message_mentions BEFORE INSERT OR UPDATE OF body, mentioned_user_ids ON public.club_comments
  FOR EACH ROW EXECUTE FUNCTION public.sanitize_message_mentions();

-- Mention markup shown as plain text: "@[Ana](uuid)" -> "@Ana".
CREATE OR REPLACE FUNCTION public.plain_message_text(body text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT regexp_replace(coalesce(body, ''),
  '@\[([^\]\n]{1,100})\]\([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\)', '@\1', 'g');
$$;

CREATE OR REPLACE FUNCTION public.notify_thread_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE kind text; thread uuid; parent_author uuid; club clubs; fallback text; author text; label text; link text;
 details jsonb; mention_ids uuid[]; reply_ids uuid[]; other_ids uuid[];
BEGIN
 IF TG_TABLE_NAME = 'club_comments' THEN
  kind = 'cycle'; thread = NEW.cycle_id;
  IF NEW.parent_id IS NOT NULL THEN SELECT c.user_id INTO parent_author FROM club_comments c WHERE c.id = NEW.parent_id; END IF;
 ELSE
  kind = NEW.thread_kind; thread = NEW.thread_id;
  IF NEW.parent_id IS NOT NULL THEN
   SELECT c.user_id INTO parent_author FROM club_messages c WHERE c.id = NEW.parent_id AND c.deleted_at IS NULL;
  END IF;
 END IF;
 IF thread IS NULL THEN RETURN NULL; END IF;
 SELECT c.* INTO club FROM clubs c WHERE c.id = NEW.club_id;
 SELECT s.default_thread_level INTO fallback FROM club_settings s WHERE s.club_id = NEW.club_id;
 SELECT
  array_agg(t.user_id) FILTER (WHERE t.class = 'mention' AND t.level <> 'muted'),
  array_agg(t.user_id) FILTER (WHERE t.class = 'reply' AND t.level IN ('all', 'replies')),
  array_agg(t.user_id) FILTER (WHERE t.class = 'other' AND t.level = 'all')
 INTO mention_ids, reply_ids, other_ids
 FROM (
  SELECT mem.user_id,
   CASE WHEN mem.user_id = ANY (NEW.mentioned_user_ids) THEN 'mention'
        WHEN mem.user_id = parent_author THEN 'reply' ELSE 'other' END AS class,
   coalesce(p.level, fallback, 'replies') AS level
  FROM club_memberships mem
  LEFT JOIN thread_notification_prefs p
    ON p.user_id = mem.user_id AND p.club_id = NEW.club_id AND p.thread_kind = kind AND p.thread_id = thread
  WHERE mem.club_id = NEW.club_id AND mem.status = 'active' AND mem.user_id <> NEW.user_id
 ) t;
 IF mention_ids IS NULL AND reply_ids IS NULL AND other_ids IS NULL THEN RETURN NULL; END IF;
 SELECT coalesce(nullif(btrim(p.name), ''), 'Alguém') INTO author FROM profiles p WHERE p.id = NEW.user_id;
 author = coalesce(author, 'Alguém');
 IF kind = 'meeting' THEN
  SELECT meeting_label(m) INTO label FROM club_meetings m WHERE m.id = thread;
  link = '/c/' || club.slug || '/encontros/' || thread;
 ELSE
  SELECT g.title INTO label FROM club_cycles c JOIN games g ON g.id = c.game_id WHERE c.id = thread;
  link = '/c/' || club.slug || '/conversa';
 END IF;
 details = jsonb_build_object('thread_kind', kind, 'thread_id', thread, 'message_id', NEW.id, 'parent_id', NEW.parent_id,
  'actor_name', author, 'preview', left(plain_message_text(NEW.body), 140), 'title', label,
  'club_name', club.name, 'club_slug', club.slug)
  || CASE WHEN kind = 'meeting' THEN jsonb_build_object('meeting_id', thread) ELSE '{}'::jsonb END;
 PERFORM notify_users(mention_ids, NEW.club_id, 'message_mention', NEW.user_id, details, link,
  author || ' mencionou você · ' || club.name, 'Abra a conversa para ver.', 'message:' || NEW.id);
 PERFORM notify_users(reply_ids, NEW.club_id, 'message_reply', NEW.user_id, details, link,
  author || ' respondeu você · ' || club.name, 'Abra a conversa para ver.', 'message:' || NEW.id);
 PERFORM notify_users(other_ids, NEW.club_id, 'message_new', NEW.user_id, details, link,
  'Nova mensagem · ' || club.name, 'Abra a conversa para ver.', 'message:' || NEW.id);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS notify_thread_message ON public.club_messages;
CREATE TRIGGER notify_thread_message AFTER INSERT ON public.club_messages
  FOR EACH ROW EXECUTE FUNCTION public.notify_thread_message();
DROP TRIGGER IF EXISTS notify_thread_message ON public.club_comments;
CREATE TRIGGER notify_thread_message AFTER INSERT ON public.club_comments
  FOR EACH ROW EXECUTE FUNCTION public.notify_thread_message();

CREATE OR REPLACE FUNCTION public.forget_message_notifications() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 DELETE FROM user_notifications n
 WHERE n.kind IN ('message_reply', 'message_mention', 'message_new') AND n.payload->>'message_id' = OLD.id::text;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS forget_message_notifications ON public.club_comments;
CREATE TRIGGER forget_message_notifications AFTER DELETE ON public.club_comments
  FOR EACH ROW EXECUTE FUNCTION public.forget_message_notifications();
DROP TRIGGER IF EXISTS forget_message_notifications ON public.club_messages;
CREATE TRIGGER forget_message_notifications AFTER DELETE OR UPDATE OF deleted_at ON public.club_messages
  FOR EACH ROW EXECUTE FUNCTION public.forget_message_notifications();

-- New cycle: in-app "novo ciclo" for the club (the push for it already exists: the 'cycle:' row
-- that set_scoped_club_game queues), and the cycle thread's notification level carried over.
-- Cycles inserted with an old start date (imports, fixtures) notify nobody.
CREATE OR REPLACE FUNCTION public.announce_club_cycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE club clubs; game_title text; previous uuid;
BEGIN
 IF TG_OP = 'DELETE' THEN
  DELETE FROM user_notifications n WHERE n.kind = 'cycle_started' AND n.dedupe_key = 'cycle-started:' || OLD.id;
  DELETE FROM thread_notification_prefs p WHERE p.thread_kind = 'cycle' AND p.thread_id = OLD.id;
  RETURN NULL;
 END IF;
 IF NEW.status <> 'active' THEN RETURN NULL; END IF;
 SELECT c.id INTO previous FROM club_cycles c WHERE c.club_id = NEW.club_id AND c.id <> NEW.id ORDER BY c.started_at DESC LIMIT 1;
 IF previous IS NOT NULL THEN
  INSERT INTO thread_notification_prefs (user_id, club_id, thread_kind, thread_id, level)
  SELECT p.user_id, p.club_id, 'cycle', NEW.id, p.level FROM thread_notification_prefs p
  WHERE p.club_id = NEW.club_id AND p.thread_kind = 'cycle' AND p.thread_id = previous
  ON CONFLICT DO NOTHING;
 END IF;
 IF NEW.started_at < now() - interval '1 day' THEN RETURN NULL; END IF;
 SELECT c.* INTO club FROM clubs c WHERE c.id = NEW.club_id;
 SELECT g.title INTO game_title FROM games g WHERE g.id = NEW.game_id;
 PERFORM notify_users(club_member_ids(NEW.club_id), NEW.club_id, 'cycle_started', coalesce(auth.uid(), NEW.selected_by),
  jsonb_build_object('cycle_id', NEW.id, 'month', NEW.month, 'game_id', NEW.game_id, 'game_title', game_title,
    'club_name', club.name, 'club_slug', club.slug),
  '/c/' || club.slug || '/jogo-do-mes', NULL, NULL, 'cycle-started:' || NEW.id);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS announce_club_cycle ON public.club_cycles;
CREATE TRIGGER announce_club_cycle AFTER INSERT OR DELETE ON public.club_cycles
  FOR EACH ROW EXECUTE FUNCTION public.announce_club_cycle();

-- Messages of one thread in the shape every thread RPC returns, newest first. SECURITY INVOKER:
-- called by thread_messages it applies the caller's RLS (membership, blocked authors); called
-- from the definer RPCs below it reads the row they just wrote.
CREATE OR REPLACE FUNCTION public.thread_message_items(
  target_kind text, target_thread uuid, target_ids uuid[] DEFAULT NULL, before timestamptz DEFAULT NULL, page_size integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); size integer := greatest(1, least(coalesce(page_size, 50), 200)); result jsonb;
BEGIN
 IF target_kind = 'cycle' THEN
  SELECT coalesce(jsonb_agg(s.item ORDER BY s.created_at DESC, s.id DESC), '[]'::jsonb) INTO result FROM (
   SELECT c.created_at, c.id, jsonb_build_object(
     'id', c.id, 'thread_kind', 'cycle', 'thread_id', c.cycle_id, 'club_id', c.club_id, 'user_id', c.user_id, 'parent_id', c.parent_id,
     'body', c.body, 'mentioned_user_ids', to_jsonb(c.mentioned_user_ids), 'created_at', c.created_at,
     'edited_at', CASE WHEN c.updated_at > c.created_at THEN c.updated_at END, 'deleted_at', NULL,
     'author', jsonb_build_object('id', c.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop),
     'parent', CASE WHEN pc.id IS NULL THEN NULL ELSE jsonb_build_object('id', pc.id, 'user_id', pc.user_id,
       'name', coalesce(pp.name, 'Membro'), 'preview', left(plain_message_text(pc.body), 140), 'deleted', false) END,
     'reactions', (SELECT coalesce(jsonb_agg(jsonb_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine, 'user_ids', to_jsonb(r.ids)) ORDER BY r.first_at), '[]'::jsonb)
                   FROM (SELECT cr.emoji, count(*) AS n, coalesce(bool_or(cr.user_id = me), false) AS mine, array_agg(cr.user_id ORDER BY cr.created_at) AS ids, min(cr.created_at) AS first_at
                         FROM comment_reactions cr WHERE cr.comment_id = c.id GROUP BY cr.emoji) r)) AS item
   FROM club_comments c
   LEFT JOIN profiles p ON p.id = c.user_id
   LEFT JOIN club_comments pc ON pc.id = c.parent_id
   LEFT JOIN profiles pp ON pp.id = pc.user_id
   WHERE c.cycle_id = target_thread AND (target_ids IS NULL OR c.id = ANY (target_ids)) AND (before IS NULL OR c.created_at < before)
   ORDER BY c.created_at DESC, c.id DESC LIMIT size) s;
 ELSE
  SELECT coalesce(jsonb_agg(s.item ORDER BY s.created_at DESC, s.id DESC), '[]'::jsonb) INTO result FROM (
   SELECT c.created_at, c.id, jsonb_build_object(
     'id', c.id, 'thread_kind', c.thread_kind, 'thread_id', c.thread_id, 'club_id', c.club_id, 'user_id', c.user_id, 'parent_id', c.parent_id,
     'body', c.body, 'mentioned_user_ids', to_jsonb(c.mentioned_user_ids), 'created_at', c.created_at,
     'edited_at', c.edited_at, 'deleted_at', c.deleted_at,
     'author', jsonb_build_object('id', c.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop),
     'parent', CASE WHEN pc.id IS NULL THEN NULL ELSE jsonb_build_object('id', pc.id, 'user_id', pc.user_id,
       'name', coalesce(pp.name, 'Membro'), 'preview', left(plain_message_text(pc.body), 140), 'deleted', pc.deleted_at IS NOT NULL) END,
     'reactions', (SELECT coalesce(jsonb_agg(jsonb_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine, 'user_ids', to_jsonb(r.ids)) ORDER BY r.first_at), '[]'::jsonb)
                   FROM (SELECT cr.emoji, count(*) AS n, coalesce(bool_or(cr.user_id = me), false) AS mine, array_agg(cr.user_id ORDER BY cr.created_at) AS ids, min(cr.created_at) AS first_at
                         FROM club_message_reactions cr WHERE cr.message_id = c.id GROUP BY cr.emoji) r)) AS item
   FROM club_messages c
   LEFT JOIN profiles p ON p.id = c.user_id
   LEFT JOIN club_messages pc ON pc.id = c.parent_id
   LEFT JOIN profiles pp ON pp.id = pc.user_id
   WHERE c.thread_kind = target_kind AND c.thread_id = target_thread
     AND (target_ids IS NULL OR c.id = ANY (target_ids)) AND (before IS NULL OR c.created_at < before)
   ORDER BY c.created_at DESC, c.id DESC LIMIT size) s;
 END IF;
 RETURN result;
END $$;

-- Club of a thread, or NULL when the thread does not exist.
CREATE OR REPLACE FUNCTION public.thread_club_id(target_kind text, target_thread uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE target_kind
  WHEN 'cycle' THEN (SELECT c.club_id FROM club_cycles c WHERE c.id = target_thread)
  WHEN 'meeting' THEN (SELECT m.club_id FROM club_meetings m WHERE m.id = target_thread) END;
$$;

-- One page of a thread (newest first; pass the returned next_before to get older messages),
-- plus the caller's notification level for it. A non-member gets an empty page.
CREATE OR REPLACE FUNCTION public.thread_messages(
  thread_kind text, thread_id uuid, before timestamptz DEFAULT NULL, page_size integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE size integer := greatest(1, least(coalesce(page_size, 50), 200)); items jsonb; club uuid; mine text; fallback text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF thread_kind IS NULL OR thread_kind NOT IN ('cycle', 'meeting') THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 items = thread_message_items(thread_kind, thread_id, NULL, before, size);
 -- RLS decides: a non-member reads no cycle/meeting row, so club stays NULL.
 IF thread_kind = 'cycle' THEN SELECT c.club_id INTO club FROM club_cycles c WHERE c.id = thread_id;
 ELSE SELECT m.club_id INTO club FROM club_meetings m WHERE m.id = thread_id; END IF;
 SELECT p.level INTO mine FROM thread_notification_prefs p
 WHERE p.user_id = auth.uid() AND p.thread_kind = thread_messages.thread_kind AND p.thread_id = thread_messages.thread_id;
 SELECT s.default_thread_level INTO fallback FROM club_settings s WHERE s.club_id = club;
 RETURN jsonb_build_object(
  'items', items,
  'next_before', CASE WHEN jsonb_array_length(items) = size THEN items->(size - 1)->>'created_at' END,
  'club_id', club,
  'notification_level', coalesce(mine, fallback, 'replies'),
  'notification_level_custom', mine IS NOT NULL,
  'club_default_level', coalesce(fallback, 'replies'));
END $$;

CREATE OR REPLACE FUNCTION public.post_thread_message(
  thread_kind text, thread_id uuid, message_body text, reply_to uuid DEFAULT NULL, mentions uuid[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE cycle club_cycles; meeting club_meetings; created uuid;
BEGIN
 IF thread_kind IS NULL OR thread_kind NOT IN ('cycle', 'meeting') THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 IF club_role(thread_club_id(thread_kind, thread_id)) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 IF message_body IS NULL OR char_length(btrim(message_body)) = 0 OR char_length(message_body) > 4000 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Escreva uma mensagem de até 4.000 caracteres.';
 END IF;
 IF NOT consume_request_limit('message') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas mensagens em pouco tempo. Aguarde um minuto.';
 END IF;
 IF thread_kind = 'cycle' THEN
  SELECT c.* INTO cycle FROM club_cycles c WHERE c.id = thread_id;
  IF cycle.status <> 'active' OR cycle.game_id IS NULL THEN
   RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A conversa deste ciclo foi encerrada.';
  END IF;
  IF reply_to IS NOT NULL AND NOT EXISTS (SELECT 1 FROM club_comments c WHERE c.id = reply_to AND c.cycle_id = cycle.id) THEN
   RAISE EXCEPTION 'message_parent_invalid' USING ERRCODE = 'P0001', HINT = 'A mensagem respondida não existe mais.';
  END IF;
  BEGIN
   INSERT INTO club_comments (club_id, cycle_id, user_id, game_id, club_month, parent_id, body, mentioned_user_ids)
   VALUES (cycle.club_id, cycle.id, auth.uid(), cycle.game_id, cycle.month, reply_to, message_body, coalesce(mentions, '{}'))
   RETURNING id INTO created;
  EXCEPTION WHEN raise_exception THEN
   -- guard_club_comment keeps its own 20-per-minute bucket with a free-text error.
   IF SQLERRM = 'Too many comments' THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas mensagens em pouco tempo. Aguarde um minuto.';
   END IF;
   RAISE;
  END;
 ELSE
  SELECT m.* INTO meeting FROM club_meetings m WHERE m.id = thread_id;
  IF reply_to IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM club_messages c WHERE c.id = reply_to AND c.thread_kind = 'meeting' AND c.thread_id = meeting.id AND c.deleted_at IS NULL) THEN
   RAISE EXCEPTION 'message_parent_invalid' USING ERRCODE = 'P0001', HINT = 'A mensagem respondida não existe mais.';
  END IF;
  INSERT INTO club_messages (club_id, thread_kind, thread_id, parent_id, user_id, body, mentioned_user_ids)
  VALUES (meeting.club_id, 'meeting', meeting.id, reply_to, auth.uid(), message_body, coalesce(mentions, '{}'))
  RETURNING id INTO created;
 END IF;
 RETURN thread_message_items(thread_kind, thread_id, ARRAY[created])->0;
END $$;

-- Only the author edits. Mentions are recomputed; editing notifies nobody.
CREATE OR REPLACE FUNCTION public.edit_thread_message(
  thread_kind text, message_id uuid, message_body text, mentions uuid[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE comment club_comments; message club_messages; thread uuid;
BEGIN
 IF message_body IS NULL OR char_length(btrim(message_body)) = 0 OR char_length(message_body) > 4000 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Escreva uma mensagem de até 4.000 caracteres.';
 END IF;
 IF thread_kind = 'cycle' THEN
  SELECT c.* INTO comment FROM club_comments c WHERE c.id = message_id;
  IF comment.id IS NULL OR club_role(comment.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF comment.user_id <> auth.uid() THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM club_cycles c WHERE c.id = comment.cycle_id AND c.status = 'active') THEN
   RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A conversa deste ciclo foi encerrada.';
  END IF;
  UPDATE club_comments c SET body = message_body, mentioned_user_ids = coalesce(mentions, '{}'), updated_at = now() WHERE c.id = comment.id;
  thread = comment.cycle_id;
 ELSIF thread_kind = 'meeting' THEN
  SELECT c.* INTO message FROM club_messages c WHERE c.id = message_id AND c.thread_kind = 'meeting';
  IF message.id IS NULL OR club_role(message.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF message.user_id <> auth.uid() THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
  IF message.deleted_at IS NOT NULL THEN
   RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0001', HINT = 'Esta mensagem foi apagada.';
  END IF;
  UPDATE club_messages c SET body = message_body, mentioned_user_ids = coalesce(mentions, '{}'), edited_at = now() WHERE c.id = message.id;
  thread = message.thread_id;
 ELSE
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 RETURN thread_message_items(thread_kind, thread, ARRAY[message_id])->0;
END $$;

-- The author or an admin/owner of the club deletes. See the header for cycle vs meeting.
CREATE OR REPLACE FUNCTION public.delete_thread_message(thread_kind text, message_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE owner_id uuid; club uuid; actor text;
BEGIN
 IF thread_kind = 'cycle' THEN SELECT c.user_id, c.club_id INTO owner_id, club FROM club_comments c WHERE c.id = message_id;
 ELSIF thread_kind = 'meeting' THEN
  SELECT c.user_id, c.club_id INTO owner_id, club FROM club_messages c WHERE c.id = message_id AND c.thread_kind = 'meeting' AND c.deleted_at IS NULL;
 ELSE RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 actor = club_role(club);
 IF club IS NULL OR actor IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 IF owner_id <> auth.uid() AND actor NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
 IF thread_kind = 'cycle' THEN
  DELETE FROM club_comments c WHERE c.id = message_id;
 ELSE
  UPDATE club_messages c SET deleted_at = now(), body = '', mentioned_user_ids = '{}' WHERE c.id = message_id;
  DELETE FROM club_message_reactions r WHERE r.message_id = delete_thread_message.message_id;
 END IF;
 IF owner_id <> auth.uid() THEN
  INSERT INTO club_audit_events (club_id, actor_id, action, payload)
  VALUES (club, auth.uid(), 'message.delete', jsonb_build_object('message_id', message_id, 'thread_kind', thread_kind, 'author_id', owner_id));
 END IF;
END $$;

-- Adds (enabled = true) or removes the caller's reaction. Returns the new state.
CREATE OR REPLACE FUNCTION public.set_thread_reaction(thread_kind text, message_id uuid, reaction text, enabled boolean DEFAULT true) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE comment club_comments; message club_messages; wanted boolean := coalesce(enabled, true);
BEGIN
 IF reaction IS NULL OR char_length(reaction) NOT BETWEEN 1 AND 32 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Reação inválida.';
 END IF;
 IF thread_kind = 'cycle' THEN
  SELECT c.* INTO comment FROM club_comments c WHERE c.id = message_id;
  IF comment.id IS NULL OR club_role(comment.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM club_cycles c WHERE c.id = comment.cycle_id AND c.status = 'active') THEN
   RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A conversa deste ciclo foi encerrada.';
  END IF;
  IF NOT wanted THEN
   DELETE FROM comment_reactions r WHERE r.comment_id = comment.id AND r.user_id = auth.uid() AND r.emoji = reaction;
  ELSIF NOT EXISTS (SELECT 1 FROM comment_reactions r WHERE r.comment_id = comment.id AND r.user_id = auth.uid() AND r.emoji = reaction) THEN
   IF NOT EXISTS (SELECT 1 FROM comment_reactions r WHERE r.comment_id = comment.id AND r.emoji = reaction)
      AND (SELECT count(DISTINCT r.emoji) FROM comment_reactions r WHERE r.comment_id = comment.id) >= 10 THEN
    RAISE EXCEPTION 'reaction_limit_reached' USING ERRCODE = 'P0001', HINT = 'Cada mensagem aceita no máximo 10 emojis diferentes.';
   END IF;
   INSERT INTO comment_reactions (comment_id, club_id, cycle_id, user_id, game_id, club_month, emoji)
   VALUES (comment.id, comment.club_id, comment.cycle_id, auth.uid(), comment.game_id, comment.club_month, reaction)
   ON CONFLICT (comment_id, user_id, emoji) DO NOTHING;
  END IF;
 ELSIF thread_kind = 'meeting' THEN
  SELECT c.* INTO message FROM club_messages c WHERE c.id = message_id AND c.thread_kind = 'meeting';
  IF message.id IS NULL OR club_role(message.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF message.deleted_at IS NOT NULL THEN
   RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0001', HINT = 'Esta mensagem foi apagada.';
  END IF;
  IF NOT wanted THEN
   DELETE FROM club_message_reactions r WHERE r.message_id = message.id AND r.user_id = auth.uid() AND r.emoji = reaction;
  ELSIF NOT EXISTS (SELECT 1 FROM club_message_reactions r WHERE r.message_id = message.id AND r.user_id = auth.uid() AND r.emoji = reaction) THEN
   PERFORM 1 FROM club_messages c WHERE c.id = message.id FOR UPDATE;
   IF NOT EXISTS (SELECT 1 FROM club_message_reactions r WHERE r.message_id = message.id AND r.emoji = reaction)
      AND (SELECT count(DISTINCT r.emoji) FROM club_message_reactions r WHERE r.message_id = message.id) >= 10 THEN
    RAISE EXCEPTION 'reaction_limit_reached' USING ERRCODE = 'P0001', HINT = 'Cada mensagem aceita no máximo 10 emojis diferentes.';
   END IF;
   INSERT INTO club_message_reactions (message_id, club_id, user_id, emoji)
   VALUES (message.id, message.club_id, auth.uid(), reaction)
   ON CONFLICT ON CONSTRAINT club_message_reactions_key DO NOTHING;
  END IF;
 ELSE
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 RETURN wanted;
END $$;

-- level: 'all' | 'replies' | 'mentions' | 'muted', or NULL to go back to the club's default.
-- Returns the level now in effect.
CREATE OR REPLACE FUNCTION public.set_thread_notification_level(thread_kind text, thread_id uuid, level text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE club uuid := thread_club_id(thread_kind, thread_id);
BEGIN
 IF club IS NULL OR club_role(club) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 IF level IS NULL THEN
  DELETE FROM thread_notification_prefs p
  WHERE p.user_id = auth.uid() AND p.thread_kind = set_thread_notification_level.thread_kind
    AND p.thread_id = set_thread_notification_level.thread_id;
  RETURN coalesce((SELECT s.default_thread_level FROM club_settings s WHERE s.club_id = club), 'replies');
 END IF;
 IF level NOT IN ('all', 'replies', 'mentions', 'muted') THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Preferência inválida.';
 END IF;
 INSERT INTO thread_notification_prefs AS p (user_id, club_id, thread_kind, thread_id, level)
 VALUES (auth.uid(), club, thread_kind, thread_id, level)
 ON CONFLICT ON CONSTRAINT thread_notification_prefs_pkey DO UPDATE SET level = EXCLUDED.level, updated_at = now();
 RETURN level;
END $$;

REVOKE ALL ON FUNCTION public.sanitize_message_mentions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_thread_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.forget_message_notifications() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.announce_club_cycle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.thread_club_id(text, uuid) FROM PUBLIC, anon, authenticated;
DO $$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'plain_message_text(text)', 'thread_message_items(text, uuid, uuid[], timestamptz, integer)',
  'thread_messages(text, uuid, timestamptz, integer)', 'post_thread_message(text, uuid, text, uuid, uuid[])',
  'edit_thread_message(text, uuid, text, uuid[])', 'delete_thread_message(text, uuid)',
  'set_thread_reaction(text, uuid, text, boolean)', 'set_thread_notification_level(text, uuid, text)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
 END LOOP;
END $$;

COMMIT;

-- ci: destructive-approved drops post_thread_message(text, uuid, text, uuid, uuid[]) and edit_thread_message(text, uuid, text, uuid[]) only to re-create them with optional spoiler arguments in the same transaction; callers using the old named arguments keep working and no data is touched
BEGIN;

ALTER TABLE public.club_messages
  ADD COLUMN IF NOT EXISTS spoiler BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS spoiler_hint TEXT;

ALTER TABLE public.club_messages DROP CONSTRAINT IF EXISTS club_messages_spoiler_hint_check;
ALTER TABLE public.club_messages ADD CONSTRAINT club_messages_spoiler_hint_check
  CHECK (spoiler_hint IS NULL OR (spoiler AND CHAR_LENGTH(BTRIM(spoiler_hint)) BETWEEN 1 AND 80));

CREATE OR REPLACE FUNCTION public.spoiler_preview(is_spoiler boolean, hint text, body text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE WHEN coalesce(is_spoiler, false)
  THEN 'Comentário com spoiler' || coalesce(' · ' || nullif(btrim(hint), ''), '')
  ELSE left(plain_message_text(body), 140) END;
$$;

CREATE OR REPLACE FUNCTION public.normalized_spoiler_hint(is_spoiler boolean, hint text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
 IF NOT coalesce(is_spoiler, false) OR nullif(btrim(hint), '') IS NULL THEN RETURN NULL; END IF;
 IF char_length(btrim(hint)) > 80 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'O aviso de spoiler deve ter até 80 caracteres.';
 END IF;
 RETURN btrim(hint);
END $$;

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
  'actor_name', author, 'preview', spoiler_preview(NEW.spoiler, NEW.spoiler_hint, NEW.body), 'title', label,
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
     'spoiler', c.spoiler, 'spoiler_hint', c.spoiler_hint, 'game_id', c.game_id,
     'author', jsonb_build_object('id', c.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop),
     'parent', CASE WHEN pc.id IS NULL THEN NULL ELSE jsonb_build_object('id', pc.id, 'user_id', pc.user_id,
       'name', coalesce(pp.name, 'Membro'), 'preview', spoiler_preview(pc.spoiler, pc.spoiler_hint, pc.body), 'deleted', false,
       'spoiler', pc.spoiler) END,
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
     'spoiler', c.spoiler, 'spoiler_hint', c.spoiler_hint, 'game_id', NULL,
     'author', jsonb_build_object('id', c.user_id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop),
     'parent', CASE WHEN pc.id IS NULL THEN NULL ELSE jsonb_build_object('id', pc.id, 'user_id', pc.user_id,
       'name', coalesce(pp.name, 'Membro'), 'preview', spoiler_preview(pc.spoiler, pc.spoiler_hint, pc.body), 'deleted', pc.deleted_at IS NOT NULL,
       'spoiler', pc.spoiler) END,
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

DROP FUNCTION IF EXISTS public.post_thread_message(text, uuid, text, uuid, uuid[]);
CREATE OR REPLACE FUNCTION public.post_thread_message(
  thread_kind text, thread_id uuid, message_body text, reply_to uuid DEFAULT NULL, mentions uuid[] DEFAULT '{}',
  message_spoiler boolean DEFAULT false, message_spoiler_hint text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE cycle club_cycles; meeting club_meetings; created uuid; is_spoiler boolean := coalesce(message_spoiler, false); hint text;
BEGIN
 IF thread_kind IS NULL OR thread_kind NOT IN ('cycle', 'meeting') THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 IF club_role(thread_club_id(thread_kind, thread_id)) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 IF message_body IS NULL OR char_length(btrim(message_body)) = 0 OR char_length(message_body) > 4000 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Escreva uma mensagem de até 4.000 caracteres.';
 END IF;
 hint = normalized_spoiler_hint(is_spoiler, message_spoiler_hint);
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
   INSERT INTO club_comments (club_id, cycle_id, user_id, game_id, club_month, parent_id, body, mentioned_user_ids, spoiler, spoiler_hint)
   VALUES (cycle.club_id, cycle.id, auth.uid(), cycle.game_id, cycle.month, reply_to, message_body, coalesce(mentions, '{}'), is_spoiler, hint)
   RETURNING id INTO created;
  EXCEPTION WHEN raise_exception THEN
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
  INSERT INTO club_messages (club_id, thread_kind, thread_id, parent_id, user_id, body, mentioned_user_ids, spoiler, spoiler_hint)
  VALUES (meeting.club_id, 'meeting', meeting.id, reply_to, auth.uid(), message_body, coalesce(mentions, '{}'), is_spoiler, hint)
  RETURNING id INTO created;
 END IF;
 RETURN thread_message_items(thread_kind, thread_id, ARRAY[created])->0;
END $$;

DROP FUNCTION IF EXISTS public.edit_thread_message(text, uuid, text, uuid[]);
CREATE OR REPLACE FUNCTION public.edit_thread_message(
  thread_kind text, message_id uuid, message_body text, mentions uuid[] DEFAULT '{}',
  message_spoiler boolean DEFAULT NULL, message_spoiler_hint text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE comment club_comments; message club_messages; thread uuid; hint text;
BEGIN
 IF message_body IS NULL OR char_length(btrim(message_body)) = 0 OR char_length(message_body) > 4000 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Escreva uma mensagem de até 4.000 caracteres.';
 END IF;
 hint = normalized_spoiler_hint(message_spoiler, message_spoiler_hint);
 IF thread_kind = 'cycle' THEN
  SELECT c.* INTO comment FROM club_comments c WHERE c.id = message_id;
  IF comment.id IS NULL OR club_role(comment.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF comment.user_id <> auth.uid() THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM club_cycles c WHERE c.id = comment.cycle_id AND c.status = 'active') THEN
   RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A conversa deste ciclo foi encerrada.';
  END IF;
  UPDATE club_comments c SET body = message_body, mentioned_user_ids = coalesce(mentions, '{}'), updated_at = now(),
   spoiler = coalesce(message_spoiler, c.spoiler),
   spoiler_hint = CASE WHEN message_spoiler IS NULL THEN c.spoiler_hint ELSE hint END
  WHERE c.id = comment.id;
  thread = comment.cycle_id;
 ELSIF thread_kind = 'meeting' THEN
  SELECT c.* INTO message FROM club_messages c WHERE c.id = message_id AND c.thread_kind = 'meeting';
  IF message.id IS NULL OR club_role(message.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF message.user_id <> auth.uid() THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
  IF message.deleted_at IS NOT NULL THEN
   RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0001', HINT = 'Esta mensagem foi apagada.';
  END IF;
  UPDATE club_messages c SET body = message_body, mentioned_user_ids = coalesce(mentions, '{}'), edited_at = now(),
   spoiler = coalesce(message_spoiler, c.spoiler),
   spoiler_hint = CASE WHEN message_spoiler IS NULL THEN c.spoiler_hint ELSE hint END
  WHERE c.id = message.id;
  thread = message.thread_id;
 ELSE
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 RETURN thread_message_items(thread_kind, thread, ARRAY[message_id])->0;
END $$;

REVOKE ALL ON FUNCTION public.normalized_spoiler_hint(boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.spoiler_preview(boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spoiler_preview(boolean, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.notify_thread_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.thread_message_items(text, uuid, uuid[], timestamptz, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.thread_message_items(text, uuid, uuid[], timestamptz, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.post_thread_message(text, uuid, text, uuid, uuid[], boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_thread_message(text, uuid, text, uuid, uuid[], boolean, text) TO authenticated;
REVOKE ALL ON FUNCTION public.edit_thread_message(text, uuid, text, uuid[], boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_thread_message(text, uuid, text, uuid[], boolean, text) TO authenticated;

COMMIT;

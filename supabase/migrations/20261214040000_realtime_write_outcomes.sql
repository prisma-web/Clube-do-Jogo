BEGIN;

CREATE OR REPLACE FUNCTION public.set_thread_reaction_outcome(thread_kind text, message_id uuid, reaction text, enabled boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE
 comment club_comments;
 message club_messages;
 wanted boolean := coalesce(enabled, true);
 reaction_id uuid;
 changed boolean := false;
 club uuid;
 thread uuid;
BEGIN
 IF reaction IS NULL OR char_length(reaction) NOT BETWEEN 1 AND 32 THEN
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Reação inválida.';
 END IF;
 IF thread_kind = 'cycle' THEN
  SELECT c.* INTO comment FROM club_comments c WHERE c.id = message_id FOR UPDATE;
  IF comment.id IS NULL OR club_role(comment.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM club_cycles c WHERE c.id = comment.cycle_id AND c.status = 'active') THEN
   RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A conversa deste ciclo foi encerrada.';
  END IF;
  club := comment.club_id;
  thread := comment.cycle_id;
  IF NOT wanted THEN
   DELETE FROM comment_reactions r WHERE r.comment_id = comment.id AND r.user_id = auth.uid() AND r.emoji = reaction RETURNING r.id INTO reaction_id;
   changed := reaction_id IS NOT NULL;
  ELSIF NOT EXISTS (SELECT 1 FROM comment_reactions r WHERE r.comment_id = comment.id AND r.user_id = auth.uid() AND r.emoji = reaction) THEN
   IF NOT EXISTS (SELECT 1 FROM comment_reactions r WHERE r.comment_id = comment.id AND r.emoji = reaction)
      AND (SELECT count(DISTINCT r.emoji) FROM comment_reactions r WHERE r.comment_id = comment.id) >= 10 THEN
    RAISE EXCEPTION 'reaction_limit_reached' USING ERRCODE = 'P0001', HINT = 'Cada mensagem aceita no máximo 10 emojis diferentes.';
   END IF;
   INSERT INTO comment_reactions (comment_id, club_id, cycle_id, user_id, game_id, club_month, emoji)
   VALUES (comment.id, comment.club_id, comment.cycle_id, auth.uid(), comment.game_id, comment.club_month, reaction)
   ON CONFLICT (comment_id, user_id, emoji) DO NOTHING
   RETURNING id INTO reaction_id;
   changed := reaction_id IS NOT NULL;
  END IF;
 ELSIF thread_kind = 'meeting' THEN
  SELECT c.* INTO message FROM club_messages c WHERE c.id = message_id AND c.thread_kind = 'meeting' FOR UPDATE;
  IF message.id IS NULL OR club_role(message.club_id) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
  IF message.deleted_at IS NOT NULL THEN
   RAISE EXCEPTION 'message_not_found' USING ERRCODE = 'P0001', HINT = 'Esta mensagem foi apagada.';
  END IF;
  club := message.club_id;
  thread := message.thread_id;
  IF NOT wanted THEN
   DELETE FROM club_message_reactions r WHERE r.message_id = message.id AND r.user_id = auth.uid() AND r.emoji = reaction RETURNING r.id INTO reaction_id;
   changed := reaction_id IS NOT NULL;
  ELSIF NOT EXISTS (SELECT 1 FROM club_message_reactions r WHERE r.message_id = message.id AND r.user_id = auth.uid() AND r.emoji = reaction) THEN
   IF NOT EXISTS (SELECT 1 FROM club_message_reactions r WHERE r.message_id = message.id AND r.emoji = reaction)
      AND (SELECT count(DISTINCT r.emoji) FROM club_message_reactions r WHERE r.message_id = message.id) >= 10 THEN
    RAISE EXCEPTION 'reaction_limit_reached' USING ERRCODE = 'P0001', HINT = 'Cada mensagem aceita no máximo 10 emojis diferentes.';
   END IF;
   INSERT INTO club_message_reactions (message_id, club_id, user_id, emoji)
   VALUES (message.id, message.club_id, auth.uid(), reaction)
   ON CONFLICT ON CONSTRAINT club_message_reactions_key DO NOTHING
   RETURNING id INTO reaction_id;
   changed := reaction_id IS NOT NULL;
  END IF;
 ELSE
  RAISE EXCEPTION 'message_invalid' USING ERRCODE = 'P0001', HINT = 'Conversa inválida.';
 END IF;
 RETURN jsonb_build_object('enabled', wanted, 'changed', changed, 'id', reaction_id, 'club_id', club, 'thread_id', thread);
END $$;

CREATE OR REPLACE FUNCTION public.set_thread_reaction(thread_kind text, message_id uuid, reaction text, enabled boolean DEFAULT true) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
 SELECT (public.set_thread_reaction_outcome(thread_kind, message_id, reaction, enabled)->>'enabled')::boolean;
$$;

CREATE OR REPLACE FUNCTION public.accept_club_invite_outcome(invite_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation club_invites; total integer; cap integer; existing club_memberships;
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 SELECT * INTO invitation FROM club_invites WHERE token_hash = invite_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid invite'; END IF;
 PERFORM 1 FROM clubs WHERE id = invitation.club_id AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable club'; END IF;
 SELECT * INTO invitation FROM club_invites WHERE token_hash = invite_hash FOR UPDATE;
 IF invitation.revoked_at IS NOT NULL OR invitation.expires_at <= now() THEN RAISE EXCEPTION 'Expired invite'; END IF;
 IF invitation.email IS NOT NULL AND lower(invitation.email) <> lower(coalesce(auth.jwt()->>'email', '')) THEN RAISE EXCEPTION 'Invite email mismatch'; END IF;
 SELECT * INTO existing FROM club_memberships WHERE club_id = invitation.club_id AND user_id = auth.uid();
 IF existing.status = 'banned' THEN RAISE EXCEPTION 'Membership blocked' USING ERRCODE = '42501'; END IF;
 IF existing.status = 'active' THEN RETURN jsonb_build_object('club_id', invitation.club_id, 'changed', false); END IF;
 IF invitation.uses >= invitation.max_uses THEN RAISE EXCEPTION 'Expired invite'; END IF;
 cap := (internal_club_plan(invitation.club_id)->>'max_members')::integer;
 SELECT count(*) INTO total FROM club_memberships WHERE club_id = invitation.club_id AND status = 'active';
 IF total >= cap THEN RAISE EXCEPTION 'Member limit reached'; END IF;
 INSERT INTO club_memberships (club_id, user_id) VALUES (invitation.club_id, auth.uid())
 ON CONFLICT (club_id, user_id) DO UPDATE SET status = 'active', role = 'member';
 UPDATE club_invites SET uses = uses + 1 WHERE id = invitation.id;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (invitation.club_id, auth.uid(), 'invite.accept', jsonb_build_object('invite_id', invitation.id));
 RETURN jsonb_build_object('club_id', invitation.club_id, 'changed', true);
END $$;

CREATE OR REPLACE FUNCTION public.accept_club_invite(invite_hash text) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
 SELECT (public.accept_club_invite_outcome(invite_hash)->>'club_id')::uuid;
$$;

REVOKE ALL ON FUNCTION public.set_thread_reaction_outcome(text, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_thread_reaction_outcome(text, uuid, text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.set_thread_reaction(text, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_thread_reaction(text, uuid, text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.accept_club_invite_outcome(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_club_invite_outcome(text) TO authenticated;
REVOKE ALL ON FUNCTION public.accept_club_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_club_invite(text) TO authenticated;

COMMIT;

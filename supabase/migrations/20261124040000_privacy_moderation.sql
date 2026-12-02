-- ci: destructive-approved drops and re-creates the personal_read policies of the five personal tables; no data change
BEGIN;
CREATE UNIQUE INDEX checkout_theme_reservation ON public.checkout_orders(club_id,theme_id) WHERE product='theme' AND status IN ('pending','paid');
CREATE OR REPLACE FUNCTION public.keep_club_record_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.club_id<>OLD.club_id OR NEW.user_id<>OLD.user_id OR NEW.game_id<>OLD.game_id THEN RAISE EXCEPTION 'Record identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vote_identity BEFORE UPDATE ON public.votes FOR EACH ROW EXECUTE FUNCTION public.keep_club_record_identity();
CREATE TRIGGER comment_identity BEFORE UPDATE ON public.club_comments FOR EACH ROW EXECUTE FUNCTION public.keep_club_record_identity();
CREATE OR REPLACE FUNCTION public.can_read_library(target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT target_user=auth.uid() OR (
 EXISTS(SELECT 1 FROM account_preferences WHERE user_id=target_user AND library_visibility='club_members')
 AND EXISTS(SELECT 1 FROM club_memberships a JOIN club_memberships b ON b.club_id=a.club_id JOIN clubs c ON c.id=a.club_id
  WHERE a.user_id=auth.uid() AND b.user_id=target_user AND a.status='active' AND b.status='active' AND c.archived_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM user_blocks WHERE (user_id=auth.uid() AND blocked_user_id=target_user) OR (user_id=target_user AND blocked_user_id=auth.uid())));
$$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['backlogs','favorite_games','game_progress','completed_games','user_platforms'] LOOP
  EXECUTE format('DROP POLICY personal_read ON public.%I',t);
  EXECUTE format('CREATE POLICY personal_read ON public.%I FOR SELECT TO authenticated USING(public.can_read_library(user_id))',t);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.revoke_club_invite(target_invite uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE target uuid;
BEGIN
 SELECT club_id INTO target FROM club_invites WHERE id=target_invite;
 IF club_role(target) IS NULL OR club_role(target) NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 UPDATE club_invites SET revoked_at=now() WHERE id=target_invite;
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(target,auth.uid(),'invite.revoke',jsonb_build_object('invite_id',target_invite));
END $$;
CREATE OR REPLACE FUNCTION public.archive_club(target_club uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM clubs WHERE id=target_club FOR UPDATE;
 IF club_role(target_club) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 INSERT INTO club_audit_events(club_id,actor_id,action) VALUES(target_club,auth.uid(),'club.archive');
 UPDATE clubs SET archived_at=now() WHERE id=target_club;
END $$;
CREATE TABLE public.account_deletion_requests(user_id uuid PRIMARY KEY REFERENCES auth.users(id),requested_at timestamptz NOT NULL DEFAULT now(),processed_at timestamptz);
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY deletion_own_read ON public.account_deletion_requests FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY deletion_own_request ON public.account_deletion_requests FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid());
DROP POLICY club_read ON public.club_comments;
CREATE POLICY club_read ON public.club_comments FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_blocks b WHERE b.user_id=auth.uid() AND b.blocked_user_id=club_comments.user_id));
COMMIT;

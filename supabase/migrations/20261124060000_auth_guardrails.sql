-- ci: destructive-approved creates the restrictive session_assurance policy on every RLS table; no data change
BEGIN;
CREATE FUNCTION public.session_assured() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND ((auth.jwt()->>'aal')='aal2' OR NOT EXISTS(SELECT 1 FROM auth.mfa_factors WHERE user_id=auth.uid() AND status='verified'));
$$;
CREATE OR REPLACE FUNCTION public.club_role(target_club uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT m.role FROM club_memberships m JOIN clubs c ON c.id=m.club_id WHERE m.club_id=target_club AND m.user_id=auth.uid() AND m.status='active' AND c.archived_at IS NULL AND session_assured();
$$;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity AND tablename<>'local_bootstrap_history' LOOP
  EXECUTE format('CREATE POLICY session_assurance ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING(public.session_assured()) WITH CHECK(public.session_assured())',t.tablename);
 END LOOP;
END $$;
CREATE FUNCTION public.guard_membership_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT session_assured() THEN RAISE EXCEPTION 'MFA required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER membership_session BEFORE INSERT OR UPDATE ON public.club_memberships FOR EACH ROW EXECUTE FUNCTION public.guard_membership_session();
CREATE OR REPLACE FUNCTION public.keep_club_record_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.club_id<>OLD.club_id OR NEW.user_id<>OLD.user_id OR NEW.game_id<>OLD.game_id OR (to_jsonb(NEW)->>'vote_month') IS DISTINCT FROM (to_jsonb(OLD)->>'vote_month') OR (to_jsonb(NEW)->>'club_month') IS DISTINCT FROM (to_jsonb(OLD)->>'club_month') THEN RAISE EXCEPTION 'Record identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.guard_reaction_scope() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM club_comments WHERE id=NEW.comment_id AND club_id=NEW.club_id AND game_id=NEW.game_id AND club_month=NEW.club_month) THEN RAISE EXCEPTION 'Invalid reaction scope'; END IF;
 IF NOT EXISTS(SELECT 1 FROM club_cycles WHERE club_id=NEW.club_id AND month=NEW.club_month AND status='active') THEN RAISE EXCEPTION 'Cycle closed'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER reaction_scope BEFORE INSERT OR UPDATE ON public.comment_reactions FOR EACH ROW EXECUTE FUNCTION public.guard_reaction_scope();
CREATE OR REPLACE FUNCTION public.accept_club_invite(invite_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE invitation club_invites; total integer; cap integer; existing club_memberships;
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO invitation FROM club_invites WHERE token_hash=invite_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid invite'; END IF;
 PERFORM 1 FROM clubs WHERE id=invitation.club_id AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable club'; END IF;
 SELECT * INTO invitation FROM club_invites WHERE token_hash=invite_hash FOR UPDATE;
 IF invitation.revoked_at IS NOT NULL OR invitation.expires_at<=now() THEN RAISE EXCEPTION 'Expired invite'; END IF;
 IF invitation.email IS NOT NULL AND lower(invitation.email)<>lower(coalesce(auth.jwt()->>'email','')) THEN RAISE EXCEPTION 'Invite email mismatch'; END IF;
 SELECT * INTO existing FROM club_memberships WHERE club_id=invitation.club_id AND user_id=auth.uid();
 IF existing.status='banned' THEN RAISE EXCEPTION 'Membership blocked' USING ERRCODE='42501'; END IF;
 IF existing.status='active' THEN RETURN invitation.club_id; END IF;
 IF invitation.uses>=invitation.max_uses THEN RAISE EXCEPTION 'Expired invite'; END IF;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM club_boosts WHERE club_id=invitation.club_id AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) THEN 50 ELSE free_members END INTO cap FROM platform_settings;
 SELECT count(*) INTO total FROM club_memberships WHERE club_id=invitation.club_id AND status='active';
 IF total>=cap THEN RAISE EXCEPTION 'Member limit reached'; END IF;
 INSERT INTO club_memberships(club_id,user_id) VALUES(invitation.club_id,auth.uid()) ON CONFLICT(club_id,user_id) DO UPDATE SET status='active',role='member';
 UPDATE club_invites SET uses=uses+1 WHERE id=invitation.id;
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(invitation.club_id,auth.uid(),'invite.accept',jsonb_build_object('invite_id',invitation.id));
 RETURN invitation.club_id;
END $$;
CREATE POLICY reports_resolve ON public.club_reports FOR UPDATE TO authenticated USING(club_role(club_id) IN ('owner','admin')) WITH CHECK(club_role(club_id) IN ('owner','admin'));
REVOKE UPDATE ON public.club_reports FROM authenticated;
GRANT UPDATE(resolved_at) ON public.club_reports TO authenticated;
ALTER TABLE public.games ALTER COLUMN duration_hours DROP NOT NULL;
COMMIT;

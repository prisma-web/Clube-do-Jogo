-- Incremental migration. Apply only after remote history/schema reconciliation and backup.
BEGIN;
CREATE TABLE IF NOT EXISTS public.clubs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(name) BETWEEN 2 AND 80),
 slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9][a-z0-9-]{2,63}$'),
 created_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now(), archived_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.club_memberships (
 club_id uuid NOT NULL REFERENCES public.clubs(id), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 role text NOT NULL DEFAULT 'member' CHECK(role IN ('owner','admin','member')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','left','removed','banned')),
 joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(club_id,user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS club_one_owner ON public.club_memberships(club_id) WHERE role='owner' AND status='active';
CREATE INDEX IF NOT EXISTS club_membership_user ON public.club_memberships(user_id,status);
CREATE TABLE IF NOT EXISTS public.club_settings (
 club_id uuid PRIMARY KEY REFERENCES public.clubs(id), vote_limit integer NOT NULL DEFAULT 3 CHECK(vote_limit BETWEEN 1 AND 10),
 cycle_days integer NOT NULL DEFAULT 30 CHECK(cycle_days BETWEEN 7 AND 90), timezone text NOT NULL DEFAULT 'America/Fortaleza',
 member_invites boolean NOT NULL DEFAULT true, active_theme text NOT NULL DEFAULT 'original'
);
CREATE TABLE IF NOT EXISTS public.club_boosts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id),
 purchaser_id uuid REFERENCES auth.users(id) ON DELETE SET NULL, order_id uuid UNIQUE,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at), revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.club_invites (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id),
 token_hash text NOT NULL UNIQUE, invited_by uuid NOT NULL REFERENCES auth.users(id),
 expires_at timestamptz NOT NULL, revoked_at timestamptz, max_uses integer NOT NULL DEFAULT 1 CHECK(max_uses BETWEEN 1 AND 50),
 uses integer NOT NULL DEFAULT 0, email text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.club_cycles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id),
 month text NOT NULL, game_id uuid REFERENCES public.games(id), status text NOT NULL CHECK(status IN ('active','closed')),
 started_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz, closed_at timestamptz,
 selected_by uuid REFERENCES auth.users(id), UNIQUE(club_id,month), UNIQUE(club_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS club_one_active_cycle ON public.club_cycles(club_id) WHERE status='active';
CREATE TABLE IF NOT EXISTS public.club_audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id),
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL, action text NOT NULL, payload jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.club_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id),
 reporter_id uuid NOT NULL REFERENCES auth.users(id), target_user_id uuid REFERENCES auth.users(id),
 reason text NOT NULL CHECK(length(reason) BETWEEN 5 AND 2000), resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.user_blocks (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 blocked_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,blocked_user_id), CHECK(user_id<>blocked_user_id)
);
CREATE TABLE IF NOT EXISTS public.account_preferences (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 library_visibility text NOT NULL DEFAULT 'private' CHECK(library_visibility IN ('private','club_members')),
 use_club_theme boolean NOT NULL DEFAULT true, push_enabled boolean NOT NULL DEFAULT true
);
-- Development default only; final free limit remains a product decision.
CREATE TABLE IF NOT EXISTS public.platform_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), free_members integer NOT NULL DEFAULT 10 CHECK(free_members BETWEEN 5 AND 50)
);
INSERT INTO public.platform_settings DEFAULT VALUES ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.club_role(target_club uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT m.role FROM club_memberships m JOIN clubs c ON c.id=m.club_id
 WHERE m.club_id=target_club AND m.user_id=auth.uid() AND m.status='active' AND c.archived_at IS NULL;
$$;
CREATE OR REPLACE FUNCTION public.club_capabilities(target_club uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE premium boolean; configured integer; free_limit integer;
BEGIN
 IF club_role(target_club) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT 1 FROM club_boosts WHERE club_id=target_club AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) INTO premium;
 SELECT vote_limit INTO configured FROM club_settings WHERE club_id=target_club;
 SELECT free_members INTO free_limit FROM platform_settings;
 RETURN jsonb_build_object('max_members',CASE WHEN premium THEN 50 ELSE free_limit END,
 'max_votes_per_member',least(coalesce(configured,3),CASE WHEN premium THEN 10 ELSE 3 END),'ads_disabled',premium,'premium',premium);
END $$;
INSERT INTO public.clubs(id,name,slug) VALUES('00000000-0000-4000-8000-000000000001','Clube do Jogo','clube-do-jogo') ON CONFLICT DO NOTHING;
INSERT INTO public.club_settings(club_id) SELECT id FROM public.clubs ON CONFLICT DO NOTHING;
INSERT INTO public.club_memberships(club_id,user_id,role)
 SELECT '00000000-0000-4000-8000-000000000001',p.id,CASE WHEN r.role='admin' THEN 'admin' ELSE 'member' END
 FROM public.profiles p LEFT JOIN public.user_roles r ON r.user_id=p.id ON CONFLICT DO NOTHING;
-- Assign one existing administrator deterministically; never grant ownership to a newly registered user.
UPDATE public.club_memberships SET role='owner' WHERE club_id='00000000-0000-4000-8000-000000000001'
 AND user_id=(SELECT user_id FROM public.club_memberships WHERE club_id='00000000-0000-4000-8000-000000000001' AND role='admin' ORDER BY joined_at,user_id LIMIT 1)
 AND NOT EXISTS(SELECT 1 FROM public.club_memberships WHERE club_id='00000000-0000-4000-8000-000000000001' AND role='owner');
INSERT INTO public.club_cycles(club_id,month,game_id,status,started_at,closed_at,selected_by)
 SELECT '00000000-0000-4000-8000-000000000001',month,game_id,status,coalesce(started_at,now()),closed_at,selected_by FROM public.club_months
 ON CONFLICT(club_id,month) DO NOTHING;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['votes','club_comments','comment_reactions','ranking_snapshots','club_cycle_events','cycle_progress_snapshots','cycle_note_snapshots','club_rewards'] LOOP
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS club_id uuid REFERENCES public.clubs(id)',t);
  EXECUTE format('UPDATE public.%I SET club_id=''00000000-0000-4000-8000-000000000001'' WHERE club_id IS NULL',t);
  EXECUTE format('ALTER TABLE public.%I ALTER COLUMN club_id SET NOT NULL',t);
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(club_id)',t||'_club_scope',t);
 END LOOP;
END $$;
ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS votes_user_id_game_id_vote_month_key;
ALTER TABLE public.votes ADD CONSTRAINT votes_club_user_game_month_key UNIQUE(club_id,user_id,game_id,vote_month);
CREATE OR REPLACE FUNCTION public.create_club(club_name text, club_slug text) RETURNS public.clubs
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE created clubs;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 IF (SELECT count(*) FROM clubs WHERE created_by=auth.uid() AND created_at>now()-interval '1 day')>=5 THEN RAISE EXCEPTION 'Daily club limit'; END IF;
 INSERT INTO clubs(name,slug,created_by) VALUES(trim(club_name),lower(club_slug),auth.uid()) RETURNING * INTO created;
 INSERT INTO club_memberships(club_id,user_id,role) VALUES(created.id,auth.uid(),'owner');
 INSERT INTO club_settings(club_id) VALUES(created.id);
 RETURN created;
END $$;
CREATE OR REPLACE FUNCTION public.accept_club_invite(invite_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE invitation club_invites; total integer; cap integer; existing club_memberships;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO invitation FROM club_invites WHERE token_hash=invite_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid invite'; END IF;
 PERFORM 1 FROM clubs WHERE id=invitation.club_id AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable club'; END IF;
 SELECT * INTO invitation FROM club_invites WHERE token_hash=invite_hash FOR UPDATE;
 IF invitation.revoked_at IS NOT NULL OR invitation.expires_at<=now() OR invitation.uses>=invitation.max_uses THEN RAISE EXCEPTION 'Expired invite'; END IF;
 IF invitation.email IS NOT NULL AND lower(invitation.email)<>lower(coalesce(auth.jwt()->>'email','')) THEN RAISE EXCEPTION 'Invite email mismatch'; END IF;
 SELECT * INTO existing FROM club_memberships WHERE club_id=invitation.club_id AND user_id=auth.uid();
 IF existing.status='banned' THEN RAISE EXCEPTION 'Membership blocked' USING ERRCODE='42501'; END IF;
 IF existing.status='active' THEN RETURN invitation.club_id; END IF;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM club_boosts WHERE club_id=invitation.club_id AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) THEN 50 ELSE free_members END INTO cap FROM platform_settings;
 SELECT count(*) INTO total FROM club_memberships WHERE club_id=invitation.club_id AND status='active';
 IF total>=cap THEN RAISE EXCEPTION 'Member limit reached'; END IF;
 INSERT INTO club_memberships(club_id,user_id) VALUES(invitation.club_id,auth.uid()) ON CONFLICT(club_id,user_id) DO UPDATE SET status='active',role='member';
 UPDATE club_invites SET uses=uses+1 WHERE id=invitation.id;
 RETURN invitation.club_id;
END $$;
CREATE OR REPLACE FUNCTION public.enforce_club_vote() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cap integer;
BEGIN
 IF club_role(NEW.club_id) IS NULL OR NEW.user_id<>auth.uid() THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM clubs WHERE id=NEW.club_id FOR UPDATE;
 SELECT (club_capabilities(NEW.club_id)->>'max_votes_per_member')::int INTO cap;
 IF EXISTS(SELECT 1 FROM club_cycles WHERE club_id=NEW.club_id AND month=NEW.vote_month AND status='closed') THEN RAISE EXCEPTION 'Cycle closed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM votes WHERE club_id=NEW.club_id AND user_id=NEW.user_id AND game_id=NEW.game_id AND vote_month=NEW.vote_month)
 AND (SELECT count(*) FROM votes WHERE club_id=NEW.club_id AND user_id=NEW.user_id AND vote_month=NEW.vote_month)>=cap THEN RAISE EXCEPTION 'Vote limit reached'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER enforce_club_vote BEFORE INSERT OR UPDATE ON public.votes FOR EACH ROW EXECUTE FUNCTION public.enforce_club_vote();
-- Replace permissive legacy policies on the affected tables, preserving their rows.
DO $$ DECLARE p record; t text; BEGIN
 FOREACH t IN ARRAY ARRAY['votes','club_comments','comment_reactions','ranking_snapshots','club_cycle_events','cycle_progress_snapshots','cycle_note_snapshots','club_rewards'] LOOP
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,t);
  END LOOP;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY club_read ON public.%I FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['clubs','club_memberships','club_settings','club_cycles','club_boosts','club_invites','club_audit_events','club_reports','account_preferences','user_blocks','platform_settings'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 END LOOP;
 FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='games' AND cmd<>'SELECT' LOOP
  EXECUTE format('DROP POLICY %I ON public.games',p.policyname);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['backlogs','favorite_games','game_progress','completed_games','user_platforms'] LOOP
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t AND cmd='SELECT' LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,t);
  END LOOP;
  EXECUTE format('CREATE POLICY personal_read ON public.%I FOR SELECT TO authenticated USING(user_id=auth.uid())',t);
 END LOOP;
END $$;
CREATE POLICY club_read ON public.clubs FOR SELECT TO authenticated USING(public.club_role(id) IS NOT NULL);
CREATE POLICY member_read ON public.club_memberships FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL OR user_id=auth.uid());
CREATE POLICY settings_read ON public.club_settings FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL);
CREATE POLICY settings_update ON public.club_settings FOR UPDATE TO authenticated USING(public.club_role(club_id) IN ('admin','owner')) WITH CHECK(public.club_role(club_id) IN ('admin','owner'));
CREATE POLICY cycle_read ON public.club_cycles FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL);
CREATE POLICY boost_read ON public.club_boosts FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL);
CREATE POLICY invite_read ON public.club_invites FOR SELECT TO authenticated USING(public.club_role(club_id) IN ('admin','owner'));
CREATE POLICY audit_read ON public.club_audit_events FOR SELECT TO authenticated USING(public.club_role(club_id) IN ('admin','owner'));
CREATE POLICY vote_insert ON public.votes FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY vote_update ON public.votes FOR UPDATE TO authenticated USING(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL) WITH CHECK(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY vote_delete ON public.votes FOR DELETE TO authenticated USING(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY comment_insert ON public.club_comments FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY comment_update ON public.club_comments FOR UPDATE TO authenticated USING(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL) WITH CHECK(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY comment_delete ON public.club_comments FOR DELETE TO authenticated USING((user_id=auth.uid() OR public.club_role(club_id) IN ('admin','owner')) AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY reaction_insert ON public.comment_reactions FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL AND EXISTS(SELECT 1 FROM public.club_comments c WHERE c.id=comment_id AND c.club_id=comment_reactions.club_id));
CREATE POLICY reaction_delete ON public.comment_reactions FOR DELETE TO authenticated USING(user_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY preferences_own ON public.account_preferences FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY blocks_own ON public.user_blocks FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY report_create ON public.club_reports FOR INSERT TO authenticated WITH CHECK(reporter_id=auth.uid() AND public.club_role(club_id) IS NOT NULL);
CREATE POLICY report_read ON public.club_reports FOR SELECT TO authenticated USING(reporter_id=auth.uid() OR public.club_role(club_id) IN ('admin','owner'));
-- Emails remain available only to the account owner through auth; public profile reads use explicit columns.
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT(id,name,avatar_url,bio,created_at) ON public.profiles TO authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.games FROM authenticated;
REVOKE ALL ON public.platform_settings FROM authenticated,anon;
COMMIT;

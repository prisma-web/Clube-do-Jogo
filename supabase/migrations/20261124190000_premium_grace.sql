BEGIN;
-- Deployment must set an approved policy. Zero is an explicit development-only default.
ALTER TABLE public.platform_settings ADD COLUMN premium_grace_days integer NOT NULL DEFAULT 0 CHECK(premium_grace_days BETWEEN 0 AND 30);
CREATE FUNCTION public.internal_club_plan(target_club uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE paid boolean; grace boolean; expiration timestamptz; grace_days integer; free_limit integer;
BEGIN
 SELECT premium_grace_days,free_members INTO grace_days,free_limit FROM platform_settings;
 SELECT EXISTS(SELECT 1 FROM club_boosts WHERE club_id=target_club AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) INTO paid;
 SELECT max(ends_at) INTO expiration FROM club_boosts WHERE club_id=target_club AND revoked_at IS NULL AND starts_at<=now();
 grace=NOT paid AND expiration IS NOT NULL AND expiration+make_interval(days=>grace_days)>now();
 RETURN jsonb_build_object('premium',paid OR grace,'in_grace',grace,'paid_until',expiration,'grace_until',expiration+make_interval(days=>grace_days),'max_members',CASE WHEN paid OR grace THEN 50 ELSE free_limit END,'plan_votes',CASE WHEN paid OR grace THEN 10 ELSE 3 END);
END $$;
REVOKE ALL ON FUNCTION public.internal_club_plan(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.club_capabilities(target_club uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE plan jsonb; configured integer; custom boolean;
BEGIN
 IF club_role(target_club) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
 plan=internal_club_plan(target_club);
 SELECT vote_limit,vote_limit_custom INTO configured,custom FROM club_settings WHERE club_id=target_club;
 RETURN plan || jsonb_build_object('max_votes_per_member',CASE WHEN custom THEN least(configured,(plan->>'plan_votes')::integer) ELSE (plan->>'plan_votes')::integer END,'ads_disabled',(plan->>'premium')::boolean);
END $$;
CREATE OR REPLACE FUNCTION public.validate_club_settings() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE maximum integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF NEW.active_theme<>'original' AND NOT EXISTS(SELECT 1 FROM club_theme_licenses WHERE club_id=NEW.club_id AND theme_id=NEW.active_theme AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Theme not owned'; END IF;
 maximum=(internal_club_plan(NEW.club_id)->>'plan_votes')::integer;
 IF NEW.vote_limit_custom AND NEW.vote_limit>maximum AND (NEW.vote_limit IS DISTINCT FROM OLD.vote_limit OR NEW.vote_limit_custom IS DISTINCT FROM OLD.vote_limit_custom) THEN RAISE EXCEPTION 'Vote limit exceeds plan'; END IF;
 RETURN NEW;
END $$;
-- Admission uses the same effective entitlement as settings and voting.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.accept_club_invite(text)'::regprocedure) INTO definition;
 definition=replace(definition,'SELECT CASE WHEN EXISTS(SELECT 1 FROM club_boosts WHERE club_id=invitation.club_id AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) THEN 50 ELSE free_members END INTO cap FROM platform_settings;', 'cap=(internal_club_plan(invitation.club_id)->>''max_members'')::integer;');
 IF position('cap=(internal_club_plan' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected admission function; review migration'; END IF;
 EXECUTE definition;
END $$;
COMMIT;

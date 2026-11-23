BEGIN;
ALTER TABLE public.club_settings ADD COLUMN vote_limit_custom boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.club_capabilities(target_club uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE premium boolean; configured integer; custom boolean; free_limit integer; plan_votes integer;
BEGIN
 IF club_role(target_club) IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT 1 FROM club_boosts WHERE club_id=target_club AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) INTO premium;
 SELECT vote_limit,vote_limit_custom INTO configured,custom FROM club_settings WHERE club_id=target_club;
 SELECT free_members INTO free_limit FROM platform_settings;plan_votes=CASE WHEN premium THEN 10 ELSE 3 END;
 RETURN jsonb_build_object('max_members',CASE WHEN premium THEN 50 ELSE free_limit END,'max_votes_per_member',CASE WHEN custom THEN least(configured,plan_votes) ELSE plan_votes END,'ads_disabled',premium,'premium',premium);
END $$;
CREATE OR REPLACE FUNCTION public.validate_club_settings() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE maximum integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF NEW.active_theme<>'original' AND NOT EXISTS(SELECT 1 FROM club_theme_licenses WHERE club_id=NEW.club_id AND theme_id=NEW.active_theme AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Theme not owned'; END IF;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM club_boosts WHERE club_id=NEW.club_id AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) THEN 10 ELSE 3 END INTO maximum;
 IF NEW.vote_limit_custom AND NEW.vote_limit>maximum AND (NEW.vote_limit IS DISTINCT FROM OLD.vote_limit OR NEW.vote_limit_custom IS DISTINCT FROM OLD.vote_limit_custom) THEN RAISE EXCEPTION 'Vote limit exceeds plan'; END IF;
 RETURN NEW;
END $$;
COMMIT;

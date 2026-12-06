BEGIN;

CREATE OR REPLACE FUNCTION public.internal_club_plan(target_club uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE paid boolean; grace boolean; expiration timestamptz; grace_days integer; free_limit integer; founding boolean;
BEGIN
 SELECT premium_grace_days,free_members INTO grace_days,free_limit FROM platform_settings;
 SELECT EXISTS(SELECT 1 FROM club_boosts WHERE club_id=target_club AND revoked_at IS NULL AND starts_at<=now() AND ends_at>now()) INTO paid;
 SELECT max(ends_at) INTO expiration FROM club_boosts WHERE club_id=target_club AND revoked_at IS NULL AND starts_at<=now();
 grace=NOT paid AND expiration IS NOT NULL AND expiration+make_interval(days=>grace_days)>now();
 founding=target_club='00000000-0000-4000-8000-000000000001';
 RETURN jsonb_build_object('premium',paid OR grace,'in_grace',grace,'paid_until',expiration,'grace_until',expiration+make_interval(days=>grace_days),'max_members',CASE WHEN paid OR grace OR founding THEN 50 ELSE free_limit END,'plan_votes',CASE WHEN founding THEN NULL WHEN paid OR grace THEN 10 ELSE 3 END);
END $$;

COMMIT;

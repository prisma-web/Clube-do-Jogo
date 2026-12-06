BEGIN;

CREATE OR REPLACE FUNCTION public.my_club_ids(roles text[] DEFAULT NULL)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(m.club_id), '{}'::uuid[])
 FROM club_memberships m JOIN clubs c ON c.id = m.club_id
 WHERE m.user_id = auth.uid() AND m.status = 'active' AND c.archived_at IS NULL
   AND (roles IS NULL OR m.role = ANY(roles)) AND session_assured();
$$;

CREATE OR REPLACE FUNCTION public.readable_library_user_ids()
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); shared uuid[]; result uuid[];
BEGIN
 IF me IS NULL THEN RETURN '{}'::uuid[]; END IF;
 SELECT array_agg(a.club_id) INTO shared
 FROM club_memberships a JOIN clubs c ON c.id = a.club_id AND c.archived_at IS NULL
 WHERE a.user_id = me AND a.status = 'active';
 IF shared IS NULL THEN RETURN '{}'::uuid[]; END IF;
 SELECT coalesce(array_agg(DISTINCT b.user_id), '{}'::uuid[]) INTO result
 FROM club_memberships b
 JOIN account_preferences p ON p.user_id = b.user_id AND p.library_visibility = 'club_members'
 WHERE b.club_id = ANY(shared) AND b.status = 'active'
   AND NOT EXISTS (SELECT 1 FROM user_blocks x
                   WHERE (x.user_id = me AND x.blocked_user_id = b.user_id)
                      OR (x.user_id = b.user_id AND x.blocked_user_id = me));
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.my_club_ids(text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.readable_library_user_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_club_ids(text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.readable_library_user_ids() TO authenticated, service_role;

ALTER POLICY club_read ON public.votes USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.comment_reactions USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.club_comments USING (
  club_id = ANY ((SELECT public.my_club_ids())::uuid[])
  AND NOT EXISTS (SELECT 1 FROM public.user_blocks b
                  WHERE b.user_id = (SELECT auth.uid()) AND b.blocked_user_id = club_comments.user_id));
ALTER POLICY member_read ON public.club_memberships USING (
  user_id = (SELECT auth.uid()) OR club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY cycle_read ON public.club_cycles USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.ranking_snapshots USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.club_rewards USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY settings_read ON public.club_settings USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.clubs USING (id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.cycle_progress_snapshots USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY club_read ON public.club_cycle_events USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY boost_read ON public.club_boosts USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY licenses_read ON public.club_theme_licenses USING (club_id = ANY ((SELECT public.my_club_ids())::uuid[]));

ALTER POLICY audit_read ON public.club_audit_events
  USING (club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]));
ALTER POLICY changes_read ON public.club_cycle_changes
  USING (club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]));
ALTER POLICY invite_read ON public.club_invites
  USING (club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]));
ALTER POLICY report_read ON public.club_reports USING (
  reporter_id = (SELECT auth.uid()) OR club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]));
ALTER POLICY orders_read ON public.checkout_orders USING (
  buyer_id = (SELECT auth.uid()) OR club_id = ANY ((SELECT public.my_club_ids(ARRAY['owner']))::uuid[]));

ALTER POLICY vote_insert ON public.votes WITH CHECK (
  user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY vote_update ON public.votes
  USING (user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]))
  WITH CHECK (user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY vote_delete ON public.votes USING (
  user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY comment_insert ON public.club_comments WITH CHECK (
  user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY comment_update ON public.club_comments
  USING (user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]))
  WITH CHECK (user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY comment_delete ON public.club_comments USING (
  (user_id = (SELECT auth.uid()) OR club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]))
  AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY reaction_insert ON public.comment_reactions WITH CHECK (
  user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[])
  AND EXISTS (SELECT 1 FROM public.club_comments c
              WHERE c.id = comment_reactions.comment_id AND c.club_id = comment_reactions.club_id));
ALTER POLICY reaction_delete ON public.comment_reactions USING (
  user_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY report_create ON public.club_reports WITH CHECK (
  reporter_id = (SELECT auth.uid()) AND club_id = ANY ((SELECT public.my_club_ids())::uuid[]));
ALTER POLICY reports_resolve ON public.club_reports
  USING (club_id = ANY ((SELECT public.my_club_ids(ARRAY['owner', 'admin']))::uuid[]))
  WITH CHECK (club_id = ANY ((SELECT public.my_club_ids(ARRAY['owner', 'admin']))::uuid[]));
ALTER POLICY settings_update ON public.club_settings
  USING (club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]))
  WITH CHECK (club_id = ANY ((SELECT public.my_club_ids(ARRAY['admin', 'owner']))::uuid[]));

ALTER POLICY personal_read ON public.backlogs USING (
  user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT public.readable_library_user_ids())::uuid[]));
ALTER POLICY personal_read ON public.game_progress USING (
  user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT public.readable_library_user_ids())::uuid[]));
ALTER POLICY personal_read ON public.favorite_games USING (
  user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT public.readable_library_user_ids())::uuid[]));
ALTER POLICY personal_read ON public.completed_games USING (
  user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT public.readable_library_user_ids())::uuid[]));
ALTER POLICY personal_read ON public.user_platforms USING (
  user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT public.readable_library_user_ids())::uuid[]));

COMMIT;

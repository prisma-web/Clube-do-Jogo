BEGIN;

CREATE OR REPLACE FUNCTION public.manage_club_member(target_club uuid, target_user uuid, action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE actor text; target text;
BEGIN
 PERFORM 1 FROM clubs WHERE id=target_club FOR UPDATE;
 actor=club_role(target_club);
 IF action='unban' THEN
  SELECT role INTO target FROM club_memberships WHERE club_id=target_club AND user_id=target_user AND status='banned';
  IF actor IS NULL OR target IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
  IF actor IN ('admin','owner') AND target<>'owner' AND (target='member' OR actor='owner') THEN
   UPDATE club_memberships SET status='removed' WHERE club_id=target_club AND user_id=target_user AND status='banned';
  ELSE RAISE EXCEPTION 'Action not permitted' USING ERRCODE='42501'; END IF;
 ELSE
  SELECT role INTO target FROM club_memberships WHERE club_id=target_club AND user_id=target_user AND status='active';
  IF actor IS NULL OR target IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
  IF action='leave' AND target_user=auth.uid() AND actor<>'owner' THEN UPDATE club_memberships SET status='left' WHERE club_id=target_club AND user_id=target_user;
  ELSIF action='transfer' AND actor='owner' AND target_user<>auth.uid() THEN
   UPDATE club_memberships SET role='admin' WHERE club_id=target_club AND user_id=auth.uid();
   UPDATE club_memberships SET role='owner' WHERE club_id=target_club AND user_id=target_user;
  ELSIF action IN ('admin','member') AND actor='owner' AND target<>'owner' THEN UPDATE club_memberships SET role=action WHERE club_id=target_club AND user_id=target_user;
  ELSIF action IN ('removed','banned') AND actor IN ('admin','owner') AND target<>'owner' AND (target='member' OR actor='owner') THEN UPDATE club_memberships SET status=action WHERE club_id=target_club AND user_id=target_user;
  ELSE RAISE EXCEPTION 'Action not permitted' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(target_club,auth.uid(),'member.'||action,jsonb_build_object('user_id',target_user));
END $function$;

REVOKE EXECUTE ON FUNCTION public.manage_club_member(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_club_member(uuid, uuid, text) TO authenticated, service_role;

COMMIT;

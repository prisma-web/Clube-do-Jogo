-- manage_club_member: new 'unban' action.
--
-- A ban (status 'banned') could not be undone: manage_club_member only acted on active
-- memberships and accept_club_invite refuses banned people. 'unban' lifts the ban by moving
-- the membership to 'removed', the same state as "Remover": the person is not put back in the
-- club without their consent nor past the plan's member limit, and can rejoin with a new
-- invite (accept_club_invite reactivates 'removed' memberships as role 'member').
--
-- Who may unban mirrors who may ban: owner and admins, but an admin only for people who were
-- plain members (an admin banned by the owner can only be unbanned by the owner). The action is
-- audited as 'member.unban' like every other action. Every other action keeps its exact
-- previous semantics (the branch below is the body of 20261124020000/20261124030000 unchanged).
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

BEGIN;
CREATE OR REPLACE FUNCTION public.scoped_cycle_undo_preview(change_event_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE event club_cycle_changes; comments_count bigint; reactions_count bigint; votes_count bigint;
BEGIN
 SELECT * INTO event FROM club_cycle_changes WHERE id=change_event_id;
 IF coalesce(club_role(event.club_id),'') NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO comments_count FROM club_comments WHERE club_id=event.club_id AND cycle_id=(event.after_cycle->>'id')::uuid;
 SELECT count(*) INTO reactions_count FROM comment_reactions WHERE club_id=event.club_id AND cycle_id=(event.after_cycle->>'id')::uuid;
 SELECT count(*) INTO votes_count FROM votes WHERE club_id=event.club_id AND cycle_id=(event.after_cycle->>'id')::uuid;
 RETURN jsonb_build_object('event_id',event.id,'cycle_month',event.after_cycle->>'month',
 'action',CASE WHEN event.before_cycle->>'id'=event.after_cycle->>'id' THEN 'game_changed' ELSE 'created' END,
 'comments',comments_count,'reactions',reactions_count,'votes',votes_count,
 'blocked',comments_count>0 OR reactions_count>0 OR (votes_count>0 AND event.before_cycle->>'id' IS DISTINCT FROM event.after_cycle->>'id'),
 'ranking_rows',0,'progress_snapshots',0,'note_snapshots',0,'reward_grants',0);
END $$;
COMMIT;

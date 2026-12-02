-- ci: destructive-approved the month-only keys and the foreign keys to club_months of the three snapshot tables are dropped and re-added in this file with club_id (club_cycles has a row per legacy month); the superseded ranking_snapshots position key gives way to the club_position index; no row is deleted
BEGIN;
ALTER TABLE public.cycle_progress_snapshots DROP CONSTRAINT cycle_progress_snapshots_cycle_month_fkey;
ALTER TABLE public.cycle_progress_snapshots DROP CONSTRAINT cycle_progress_snapshots_cycle_month_game_id_user_id_key;
ALTER TABLE public.cycle_progress_snapshots ADD UNIQUE(club_id,cycle_month,game_id,user_id);
ALTER TABLE public.cycle_progress_snapshots ADD FOREIGN KEY(club_id,cycle_month) REFERENCES public.club_cycles(club_id,month);
ALTER TABLE public.cycle_note_snapshots DROP CONSTRAINT cycle_note_snapshots_cycle_month_fkey;
ALTER TABLE public.cycle_note_snapshots DROP CONSTRAINT cycle_note_snapshots_pkey;
ALTER TABLE public.cycle_note_snapshots ADD PRIMARY KEY(club_id,cycle_month,note_id);
ALTER TABLE public.cycle_note_snapshots ADD FOREIGN KEY(club_id,cycle_month) REFERENCES public.club_cycles(club_id,month);
ALTER TABLE public.ranking_snapshots DROP CONSTRAINT ranking_snapshots_pkey;
ALTER TABLE public.ranking_snapshots DROP CONSTRAINT IF EXISTS ranking_snapshots_voting_month_position_key;
ALTER TABLE public.ranking_snapshots ADD PRIMARY KEY(club_id,voting_month,game_id);
CREATE INDEX ranking_snapshots_club_position ON public.ranking_snapshots(club_id,voting_month,position);
CREATE TABLE public.club_cycle_changes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid NOT NULL REFERENCES public.clubs(id),before_cycle jsonb,after_cycle jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),reverted_at timestamptz);
ALTER TABLE public.club_cycle_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY changes_read ON public.club_cycle_changes FOR SELECT TO authenticated USING(club_role(club_id) IN ('owner','admin'));
CREATE FUNCTION public.freeze_scoped_cycle(target_club uuid,cycle_key text,next_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE selected uuid;
BEGIN
 SELECT game_id INTO selected FROM club_cycles WHERE club_id=target_club AND month=cycle_key;
 INSERT INTO cycle_progress_snapshots(club_id,cycle_month,game_id,user_id,status,rating,rating_mode,rating_details,started_at,finished_at)
 SELECT target_club,cycle_key,selected,m.user_id,coalesce(p.status,'not_started'),p.rating,p.rating_mode,p.rating_details,p.started_at,p.finished_at
 FROM club_memberships m LEFT JOIN game_progress p ON p.user_id=m.user_id AND p.game_id=selected
 WHERE m.club_id=target_club AND m.status='active' ON CONFLICT DO NOTHING;
 INSERT INTO cycle_note_snapshots(club_id,cycle_month,note_id,user_id,game_id,body,image_data_url,created_at,updated_at)
 SELECT target_club,cycle_key,n.id,n.user_id,n.game_id,n.body,n.image_data_url,n.created_at,n.updated_at FROM game_notes n JOIN club_memberships m ON m.user_id=n.user_id AND m.club_id=target_club AND m.status='active'
 WHERE n.game_id=selected ON CONFLICT DO NOTHING;
 WITH counts AS (
 SELECT v.game_id,count(*)::int vote_count,array_agg(v.user_id) voter_ids FROM votes v WHERE v.club_id=target_club AND v.vote_month=next_key GROUP BY v.game_id
 ), scored AS (
 SELECT c.*,g.title,coalesce(p.finished,0)::int completed_count,coalesce(p.users,'{}'::uuid[]) completed_user_ids,
 CASE WHEN g.duration_hours<8 THEN 1 WHEN g.duration_hours<=15 THEN 3 WHEN g.duration_hours<=20 THEN 2 ELSE 1 END::numeric playtime_points,
 coalesce(nullif(g.average_rating,0),50)/100.0 rating_multiplier
 FROM counts c JOIN games g ON g.id=c.game_id LEFT JOIN LATERAL (SELECT count(*) finished,array_agg(gp.user_id) users FROM game_progress gp JOIN club_memberships m ON m.user_id=gp.user_id AND m.club_id=target_club AND m.status='active' WHERE gp.game_id=c.game_id AND gp.status='finished') p ON true
 ), totals AS (SELECT *,vote_count*2*playtime_points*rating_multiplier/greatest(completed_count*2,1) total_points FROM scored)
 INSERT INTO ranking_snapshots(club_id,voting_month,target_month,game_id,position,vote_count,completed_count,voter_ids,completed_user_ids,playtime_points,rating_multiplier,total_points)
 SELECT target_club,cycle_key,next_key,game_id,row_number() OVER(ORDER BY total_points DESC,title)::int,vote_count,completed_count,voter_ids,completed_user_ids,playtime_points,rating_multiplier,round(total_points,1) FROM totals ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.freeze_scoped_cycle(uuid,text,text) FROM PUBLIC,authenticated,anon;
CREATE OR REPLACE FUNCTION public.set_scoped_club_game(target_club uuid,selected_game_id uuid,mode text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE active club_cycles; result club_cycles; cycle_key text; days integer; event uuid;
BEGIN
 IF coalesce(club_role(target_club),'') NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF mode NOT IN ('current','next') THEN RAISE EXCEPTION 'Invalid mode'; END IF;
 PERFORM 1 FROM clubs WHERE id=target_club FOR UPDATE;
 SELECT * INTO active FROM club_cycles WHERE club_id=target_club AND status='active';
 SELECT cycle_days INTO days FROM club_settings WHERE club_id=target_club;
 cycle_key=coalesce(active.month,to_char(now(),'YYYY-MM'));
 IF mode='next' AND active.id IS NOT NULL THEN
  cycle_key=to_char(to_date(active.month||'-01','YYYY-MM-DD')+interval '1 month','YYYY-MM');
  PERFORM freeze_scoped_cycle(target_club,active.month,cycle_key);
  UPDATE club_cycles SET status='closed',closed_at=now() WHERE id=active.id;
 END IF;
 INSERT INTO club_cycles(club_id,month,game_id,status,selected_by,ends_at) VALUES(target_club,cycle_key,selected_game_id,'active',auth.uid(),now()+make_interval(days=>days))
 ON CONFLICT(club_id,month) DO UPDATE SET game_id=EXCLUDED.game_id,selected_by=auth.uid() RETURNING * INTO result;
 INSERT INTO club_cycle_changes(club_id,before_cycle,after_cycle) VALUES(target_club,CASE WHEN active.id IS NULL THEN NULL ELSE to_jsonb(active) END,to_jsonb(result)) RETURNING id INTO event;
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(target_club,auth.uid(),'cycle.select',jsonb_build_object('event_id',event,'cycle_id',result.id));
 INSERT INTO notification_outbox(club_id,event_key,payload) VALUES(target_club,'cycle:'||event,jsonb_build_object('type','cycle','game_id',selected_game_id));
 RETURN jsonb_build_object('undo_event_id',event,'month',cycle_key,'cycle_id',result.id);
END $$;
CREATE FUNCTION public.scoped_cycle_undo_preview(change_event_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE event club_cycle_changes;
BEGIN
 SELECT * INTO event FROM club_cycle_changes WHERE id=change_event_id;
 IF coalesce(club_role(event.club_id),'') NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('event_id',event.id,'cycle_month',event.after_cycle->>'month','action',CASE WHEN event.before_cycle->>'id'=event.after_cycle->>'id' THEN 'replaced' ELSE 'created' END,
 'comments',(SELECT count(*) FROM club_comments WHERE club_id=event.club_id AND club_month=event.after_cycle->>'month'),
 'reactions',(SELECT count(*) FROM comment_reactions WHERE club_id=event.club_id AND club_month=event.after_cycle->>'month'),'votes',0,'ranking_rows',0,'progress_snapshots',0,'note_snapshots',0,'reward_grants',0);
END $$;
CREATE FUNCTION public.scoped_cycle_undo(change_event_id uuid,force_delete boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE event club_cycle_changes; previous club_cycles; current_cycle club_cycles;
BEGIN
 SELECT * INTO event FROM club_cycle_changes WHERE id=change_event_id;
 IF coalesce(club_role(event.club_id),'') NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM clubs WHERE id=event.club_id FOR UPDATE;
 SELECT * INTO event FROM club_cycle_changes WHERE id=change_event_id FOR UPDATE;
 IF event.reverted_at IS NOT NULL OR EXISTS(SELECT 1 FROM club_cycle_changes WHERE club_id=event.club_id AND created_at>event.created_at AND reverted_at IS NULL) THEN RAISE EXCEPTION 'Only latest change can be undone'; END IF;
 SELECT * INTO previous FROM jsonb_populate_record(NULL::club_cycles,event.before_cycle);
 SELECT * INTO current_cycle FROM club_cycles WHERE id=(event.after_cycle->>'id')::uuid AND status='active';
 IF current_cycle.id IS NULL OR current_cycle.game_id<>(event.after_cycle->>'game_id')::uuid THEN RAISE EXCEPTION 'Cycle changed'; END IF;
 IF EXISTS(SELECT 1 FROM club_comments WHERE club_id=event.club_id AND club_month=current_cycle.month) THEN
  RAISE EXCEPTION 'Cycle has contributions; moderate them before undo';
 END IF;
 IF previous.id=current_cycle.id THEN UPDATE club_cycles SET game_id=previous.game_id,selected_by=previous.selected_by WHERE id=previous.id;
 ELSE
  DELETE FROM club_cycles WHERE id=current_cycle.id;
  IF previous.id IS NOT NULL THEN
   DELETE FROM cycle_progress_snapshots WHERE club_id=event.club_id AND cycle_month=previous.month;
   DELETE FROM cycle_note_snapshots WHERE club_id=event.club_id AND cycle_month=previous.month;
   DELETE FROM ranking_snapshots WHERE club_id=event.club_id AND voting_month=previous.month;
   UPDATE club_cycles SET status='active',closed_at=NULL WHERE id=previous.id;
  END IF;
 END IF;
 UPDATE club_cycle_changes SET reverted_at=now() WHERE id=event.id;
 UPDATE notification_outbox SET state='cancelled' WHERE event_key='cycle:'||event.id AND state='pending';
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(event.club_id,auth.uid(),'cycle.undo',jsonb_build_object('event_id',event.id));
 RETURN jsonb_build_object('redo_event_id',event.id,'redo_expires_at',now()+interval '5 minutes');
END $$;
CREATE FUNCTION public.scoped_cycle_redo(change_event_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE event club_cycle_changes;
BEGIN
 SELECT * INTO event FROM club_cycle_changes WHERE id=change_event_id;
 IF coalesce(club_role(event.club_id),'') NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM clubs WHERE id=event.club_id FOR UPDATE;
 IF event.reverted_at IS NULL OR event.reverted_at<now()-interval '5 minutes' OR EXISTS(SELECT 1 FROM club_cycle_changes WHERE club_id=event.club_id AND created_at>event.reverted_at AND reverted_at IS NULL) THEN RAISE EXCEPTION 'Redo expired or superseded'; END IF;
 UPDATE club_cycle_changes SET reverted_at=NULL WHERE id=event.id;
 RETURN set_scoped_club_game(event.club_id,(event.after_cycle->>'game_id')::uuid,CASE WHEN event.before_cycle->>'id'=event.after_cycle->>'id' OR event.before_cycle IS NULL THEN 'current' ELSE 'next' END);
END $$;
COMMIT;

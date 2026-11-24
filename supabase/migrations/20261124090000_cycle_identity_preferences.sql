BEGIN;
ALTER TABLE public.ranking_snapshots DROP CONSTRAINT IF EXISTS ranking_snapshots_club_id_voting_month_position_key;
ALTER TABLE public.votes ADD COLUMN cycle_id uuid;
ALTER TABLE public.club_comments ADD COLUMN cycle_id uuid;
ALTER TABLE public.comment_reactions ADD COLUMN cycle_id uuid;
-- The backfill is not a member acting: the member-facing guards (membership, open cycle, rate
-- limit) would reject it without a session, so they are off for these three statements only.
ALTER TABLE public.votes DISABLE TRIGGER enforce_club_vote;
ALTER TABLE public.club_comments DISABLE TRIGGER guard_club_comment;
ALTER TABLE public.comment_reactions DISABLE TRIGGER reaction_scope;
UPDATE public.votes v SET cycle_id=c.id FROM public.club_cycles c WHERE c.club_id=v.club_id AND c.month=to_char(to_date(v.vote_month||'-01','YYYY-MM-DD')-interval '1 month','YYYY-MM');
UPDATE public.club_comments r SET cycle_id=c.id FROM public.club_cycles c WHERE c.club_id=r.club_id AND c.month=r.club_month;
UPDATE public.comment_reactions r SET cycle_id=c.id FROM public.club_cycles c WHERE c.club_id=r.club_id AND c.month=r.club_month;
ALTER TABLE public.votes ENABLE TRIGGER enforce_club_vote;
ALTER TABLE public.club_comments ENABLE TRIGGER guard_club_comment;
ALTER TABLE public.comment_reactions ENABLE TRIGGER reaction_scope;
ALTER TABLE public.votes ADD FOREIGN KEY(club_id,cycle_id) REFERENCES public.club_cycles(club_id,id);
ALTER TABLE public.club_comments ADD FOREIGN KEY(club_id,cycle_id) REFERENCES public.club_cycles(club_id,id);
ALTER TABLE public.comment_reactions ADD FOREIGN KEY(club_id,cycle_id) REFERENCES public.club_cycles(club_id,id);
-- Legacy orphan rows remain readable; all new contributions require a canonical cycle.
CREATE FUNCTION public.bind_club_cycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE expected uuid; key text;
BEGIN
 key=CASE WHEN TG_TABLE_NAME='votes' THEN to_char(to_date((to_jsonb(NEW)->>'vote_month')||'-01','YYYY-MM-DD')-interval '1 month','YYYY-MM') ELSE to_jsonb(NEW)->>'club_month' END;
 SELECT id INTO expected FROM club_cycles WHERE club_id=NEW.club_id AND month=key AND status='active';
 IF expected IS NULL OR (NEW.cycle_id IS NOT NULL AND NEW.cycle_id<>expected) THEN RAISE EXCEPTION 'Invalid or closed cycle'; END IF;
 NEW.cycle_id=expected; RETURN NEW;
END $$;
CREATE TRIGGER bind_vote_cycle BEFORE INSERT OR UPDATE ON public.votes FOR EACH ROW EXECUTE FUNCTION public.bind_club_cycle();
CREATE TRIGGER bind_comment_cycle BEFORE INSERT OR UPDATE ON public.club_comments FOR EACH ROW EXECUTE FUNCTION public.bind_club_cycle();
CREATE TRIGGER bind_reaction_cycle BEFORE INSERT OR UPDATE ON public.comment_reactions FOR EACH ROW EXECUTE FUNCTION public.bind_club_cycle();
ALTER FUNCTION public.freeze_scoped_cycle(uuid,text,text) RENAME TO freeze_scoped_cycle_base;
CREATE FUNCTION public.freeze_scoped_cycle(target_club uuid,cycle_key text,next_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM freeze_scoped_cycle_base(target_club,cycle_key,next_key);
 WITH counts AS (
  SELECT game_id,count(*) FILTER(WHERE choice='would_play') yes,count(*) FILTER(WHERE choice='would_not_play') no,
  coalesce(array_agg(user_id) FILTER(WHERE choice='would_play'),'{}'::uuid[]) yes_users,coalesce(array_agg(user_id) FILTER(WHERE choice='would_not_play'),'{}'::uuid[]) no_users
  FROM votes WHERE club_id=target_club AND vote_month=next_key GROUP BY game_id
 ) UPDATE ranking_snapshots s SET would_play_count=c.yes,would_not_play_count=c.no,would_play_user_ids=c.yes_users,would_not_play_user_ids=c.no_users,legacy_total_points=s.total_points,total_points=c.yes-c.no
 FROM counts c WHERE s.club_id=target_club AND s.voting_month=cycle_key AND s.game_id=c.game_id;
 WITH ranked AS (SELECT game_id,dense_rank() OVER(ORDER BY total_points DESC)::int position FROM ranking_snapshots WHERE club_id=target_club AND voting_month=cycle_key)
 UPDATE ranking_snapshots s SET position=r.position FROM ranked r WHERE s.club_id=target_club AND s.voting_month=cycle_key AND s.game_id=r.game_id;
END $$;
REVOKE ALL ON FUNCTION public.freeze_scoped_cycle(uuid,text,text),public.freeze_scoped_cycle_base(uuid,text,text) FROM PUBLIC,authenticated,anon;
COMMIT;

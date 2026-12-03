-- ci: destructive-approved replaces club_rewards_club_month_fkey (to club_months) with a club-scoped foreign key to club_cycles after cycle_id is backfilled; no row is deleted
BEGIN;
ALTER TABLE public.club_rewards ADD COLUMN IF NOT EXISTS eligibility text NOT NULL DEFAULT 'finished';
ALTER TABLE public.club_rewards ADD COLUMN cycle_id uuid;
UPDATE public.club_rewards r SET cycle_id=c.id FROM public.club_cycles c WHERE c.club_id=r.club_id AND c.month=r.club_month;
ALTER TABLE public.club_rewards DROP CONSTRAINT IF EXISTS club_rewards_club_month_fkey;
ALTER TABLE public.club_rewards ADD FOREIGN KEY(club_id,cycle_id) REFERENCES public.club_cycles(club_id,id);
CREATE FUNCTION public.scoped_cycle_rewards() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF OLD.status='active' AND NEW.status='closed' THEN
  INSERT INTO user_reward_grants(reward_id,user_id)
  SELECT r.id,p.user_id FROM club_rewards r JOIN cycle_progress_snapshots p ON p.club_id=r.club_id AND p.cycle_month=r.club_month
  WHERE r.club_id=NEW.club_id AND r.cycle_id=NEW.id AND (r.eligibility='all_members' OR p.status='finished') ON CONFLICT DO NOTHING;
 ELSIF OLD.status='closed' AND NEW.status='active' THEN
  DELETE FROM user_reward_grants WHERE reward_id IN(SELECT id FROM club_rewards WHERE club_id=NEW.club_id AND cycle_id=NEW.id);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER scoped_cycle_rewards AFTER UPDATE OF status ON public.club_cycles FOR EACH ROW EXECUTE FUNCTION public.scoped_cycle_rewards();
COMMIT;

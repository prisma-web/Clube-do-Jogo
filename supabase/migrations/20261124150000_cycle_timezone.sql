BEGIN;
CREATE FUNCTION public.schedule_club_cycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE days integer; zone text;
BEGIN
 SELECT cycle_days,timezone INTO days,zone FROM club_settings WHERE club_id=NEW.club_id;
 NEW.ends_at=((NEW.started_at AT TIME ZONE zone)+make_interval(days=>days)) AT TIME ZONE zone;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_club_cycle BEFORE INSERT ON public.club_cycles FOR EACH ROW EXECUTE FUNCTION public.schedule_club_cycle();
COMMIT;

BEGIN;
CREATE FUNCTION public.snapshot_defaults() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.rating_mode=coalesce(NEW.rating_mode,'simple');RETURN NEW;
END $$;
CREATE TRIGGER snapshot_defaults BEFORE INSERT ON public.cycle_progress_snapshots FOR EACH ROW EXECUTE FUNCTION public.snapshot_defaults();
COMMIT;

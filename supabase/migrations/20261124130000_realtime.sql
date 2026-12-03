-- ci: destructive-approved adds club tables to the supabase_realtime publication; no data change
BEGIN;
DO $$ DECLARE target text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
  FOREACH target IN ARRAY ARRAY['club_memberships','club_cycles','club_settings'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=target) THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',target);
   END IF;
  END LOOP;
 END IF;
END $$;
COMMIT;

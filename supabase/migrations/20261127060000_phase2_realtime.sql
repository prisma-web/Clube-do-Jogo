-- Phase 2 realtime: the new club tables and the personal inbox join the supabase_realtime
-- publication (only what is missing, like 20261124130000 and 20261126070000). Realtime applies
-- each table's RLS to INSERT/UPDATE events, so a subscriber receives only rows it may read.
-- DELETE events carry just the primary key and are not filtered, which is why the vote, RSVP
-- and reaction tables have a surrogate id as primary key.
-- Diary tables are not published: the diary and the friends feed are read on demand.
BEGIN;
DO $$
DECLARE target text;
BEGIN
 IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
  FOREACH target IN ARRAY ARRAY['user_notifications', 'club_meetings', 'club_meeting_options', 'club_meeting_option_votes',
    'club_meeting_rsvps', 'club_messages', 'club_message_reactions'] LOOP
   IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = target) THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target);
   END IF;
  END LOOP;
 END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;

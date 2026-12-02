-- ci: destructive-approved adds the new conversation tables to the supabase_realtime publication; no data change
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

-- ci: destructive-approved adds club_comments and comment_reactions to the supabase_realtime publication; no data change
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_club_vote() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cap integer;
BEGIN
 IF club_role(NEW.club_id) IS NULL OR NEW.user_id <> auth.uid() THEN
  RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501';
 END IF;
 PERFORM 1 FROM clubs WHERE id = NEW.club_id FOR UPDATE;
 IF EXISTS (SELECT 1 FROM club_cycles WHERE club_id = NEW.club_id AND month = NEW.vote_month AND status = 'closed') THEN
  RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A votação deste ciclo já foi encerrada.';
 END IF;
 IF NEW.choice = 'would_play' THEN
  SELECT (club_capabilities(NEW.club_id)->>'max_votes_per_member')::int INTO cap;
  IF (SELECT count(*) FROM votes
      WHERE club_id = NEW.club_id AND user_id = NEW.user_id AND vote_month = NEW.vote_month
        AND choice = 'would_play' AND game_id <> NEW.game_id) >= cap THEN
   RAISE EXCEPTION 'vote_limit_reached' USING ERRCODE = 'P0001', DETAIL = cap::text,
     HINT = format('Você já usou seus %s votos "Jogaria" neste ciclo. Remova um para votar neste jogo.', cap);
  END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.bind_club_cycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE expected uuid; key text;
BEGIN
 key = CASE WHEN TG_TABLE_NAME = 'votes'
   THEN to_char(to_date((to_jsonb(NEW)->>'vote_month') || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM')
   ELSE to_jsonb(NEW)->>'club_month' END;
 SELECT id INTO expected FROM club_cycles WHERE club_id = NEW.club_id AND month = key AND status = 'active';
 IF expected IS NULL OR (NEW.cycle_id IS NOT NULL AND NEW.cycle_id <> expected) THEN
  RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'Este ciclo não está aberto.';
 END IF;
 NEW.cycle_id = expected;
 RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
 IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
  FOREACH t IN ARRAY ARRAY['club_comments', 'comment_reactions'] LOOP
   IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                  WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
   END IF;
  END LOOP;
 END IF;
END $$;

COMMIT;

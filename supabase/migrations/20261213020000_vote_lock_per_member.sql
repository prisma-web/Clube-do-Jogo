CREATE OR REPLACE FUNCTION public.enforce_club_vote()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cap integer;
BEGIN
 IF club_role(NEW.club_id) IS NULL OR NEW.user_id <> auth.uid() THEN
  RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501';
 END IF;
 IF EXISTS (SELECT 1 FROM club_cycles WHERE club_id = NEW.club_id AND month = NEW.vote_month AND status = 'closed') THEN
  RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'A votação deste ciclo já foi encerrada.';
 END IF;
 IF NEW.choice = 'would_play' THEN
  SELECT (club_capabilities(NEW.club_id)->>'max_votes_per_member')::int INTO cap;
  IF cap IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtextextended(NEW.club_id::text || ':' || NEW.user_id::text || ':' || NEW.vote_month, 0));
   IF (SELECT count(*) FROM votes
       WHERE club_id = NEW.club_id AND user_id = NEW.user_id AND vote_month = NEW.vote_month
         AND choice = 'would_play' AND game_id <> NEW.game_id) >= cap THEN
    RAISE EXCEPTION 'vote_limit_reached' USING ERRCODE = 'P0001', DETAIL = cap::text,
      HINT = format('Você já usou seus %s votos "Jogaria" neste ciclo. Remova um para votar neste jogo.', cap);
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $function$;

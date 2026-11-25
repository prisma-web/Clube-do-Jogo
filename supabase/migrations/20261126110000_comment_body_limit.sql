BEGIN;

CREATE OR REPLACE FUNCTION public.guard_club_comment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF char_length(trim(NEW.body)) = 0 THEN RAISE EXCEPTION 'Invalid comment'; END IF;
 IF (TG_OP = 'INSERT' OR NEW.body IS DISTINCT FROM OLD.body) AND char_length(NEW.body) > 4000 THEN
  RAISE EXCEPTION 'Invalid comment';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM club_cycles WHERE club_id=NEW.club_id AND month=NEW.club_month AND game_id=NEW.game_id AND status='active') THEN RAISE EXCEPTION 'Cycle is not active'; END IF;
 IF NEW.parent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM club_comments WHERE id=NEW.parent_id AND club_id=NEW.club_id AND club_month=NEW.club_month AND game_id=NEW.game_id) THEN RAISE EXCEPTION 'Invalid reply'; END IF;
 IF TG_OP='INSERT' AND NOT consume_request_limit('comment') THEN RAISE EXCEPTION 'Too many comments'; END IF;
 RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.guard_club_comment() FROM PUBLIC, anon;

COMMIT;

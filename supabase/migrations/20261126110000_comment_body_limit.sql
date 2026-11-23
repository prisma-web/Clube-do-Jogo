-- guard_club_comment: the body limit matches the composer's 4,000 characters.
--
-- The web composer (components/timeline.tsx MAX_COMMENT_LENGTH) and the data package
-- (normalizeBody) accept at most 4,000 characters, but the trigger allowed 10,000, and the
-- table CHECK (club_comments_body_check) bounds only the trimmed text. A direct API call could
-- therefore store a body padded with whitespace up to 10,000 characters. The trigger now
-- refuses more than 4,000 characters, untrimmed, with the same 'Invalid comment' error.
--
-- Existing rows stay valid: the limit applies to inserts and to updates that change the body,
-- so a row written under the old rule is never rejected by an unrelated update. No data is
-- rewritten. The rest of the trigger is unchanged.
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

-- Trigger function: no grants needed (EXECUTE is checked when the trigger is created).
REVOKE EXECUTE ON FUNCTION public.guard_club_comment() FROM PUBLIC, anon;

COMMIT;

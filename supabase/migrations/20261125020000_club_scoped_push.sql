-- Ports master's push-notification state (ranking leader, "three new games") and the avatar crop
-- column to the multi-club model. Additive: existing rows are kept and attributed to the legacy club,
-- which owns every pre-multi-club record (see 20261124010000_multi_club_foundation.sql).
BEGIN;

-- Avatar crop (master's migration_avatar_crop.sql, applied by hand in production) must be readable and
-- writable through the column grants that the hardening migration introduced.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_crop jsonb;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_avatar_crop_valid;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_avatar_crop_valid CHECK (
  avatar_crop IS NULL OR (
    jsonb_typeof(avatar_crop) = 'object'
    AND avatar_crop ?& ARRAY['x', 'y', 'zoom']
    AND (avatar_crop->>'x')::numeric BETWEEN 0 AND 100
    AND (avatar_crop->>'y')::numeric BETWEEN 0 AND 100
    AND (avatar_crop->>'zoom')::numeric BETWEEN 1 AND 2.5
  )
);
GRANT SELECT(avatar_crop) ON public.profiles TO authenticated;
GRANT UPDATE(avatar_crop) ON public.profiles TO authenticated;

-- Ranking leader: one state per club and vote month.
CREATE TABLE IF NOT EXISTS public.push_notification_states (
  state_key TEXT PRIMARY KEY,
  value_uuid UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.push_notification_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_notification_states FROM anon, authenticated;
GRANT ALL ON public.push_notification_states TO service_role;

UPDATE public.push_notification_states
SET state_key = 'ranking-leader:00000000-0000-4000-8000-000000000001:' || substr(state_key, length('ranking-leader:') + 1)
WHERE state_key ~ '^ranking-leader:\d{4}-\d{2}$';

DROP FUNCTION IF EXISTS public.claim_ranking_leader_notification(TEXT, UUID, UUID);
CREATE OR REPLACE FUNCTION public.claim_ranking_leader_notification(
  target_club_id UUID,
  target_vote_month TEXT,
  expected_previous_leader_id UUID,
  new_leader_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  key TEXT := 'ranking-leader:' || target_club_id || ':' || target_vote_month;
  stored_leader_id UUID;
BEGIN
  IF target_vote_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'invalid vote month' USING ERRCODE = '22023';
  END IF;
  SELECT value_uuid INTO stored_leader_id FROM public.push_notification_states WHERE state_key = key FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.push_notification_states (state_key, value_uuid) VALUES (key, new_leader_id)
    ON CONFLICT (state_key) DO NOTHING;
    RETURN expected_previous_leader_id IS NOT NULL
      AND expected_previous_leader_id IS DISTINCT FROM new_leader_id
      AND new_leader_id IS NOT NULL;
  END IF;
  IF stored_leader_id IS NOT DISTINCT FROM new_leader_id THEN
    RETURN FALSE;
  END IF;
  UPDATE public.push_notification_states SET value_uuid = new_leader_id, updated_at = NOW() WHERE state_key = key;
  RETURN stored_leader_id IS NOT NULL AND new_leader_id IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_ranking_leader_notification(UUID, TEXT, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_ranking_leader_notification(UUID, TEXT, UUID, UUID) TO service_role;

-- "Three new games" notice: keyed by club. The original CHECK used '^\\d{4}…', which under
-- standard_conforming_strings demands a literal backslash and rejected every real month.
ALTER TABLE public.vote_threshold_notification_states ADD COLUMN IF NOT EXISTS club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE;
UPDATE public.vote_threshold_notification_states SET club_id = '00000000-0000-4000-8000-000000000001' WHERE club_id IS NULL;
ALTER TABLE public.vote_threshold_notification_states ALTER COLUMN club_id SET NOT NULL;
ALTER TABLE public.vote_threshold_notification_states DROP CONSTRAINT IF EXISTS vote_threshold_notification_states_vote_month_check;
ALTER TABLE public.vote_threshold_notification_states ADD CONSTRAINT vote_threshold_notification_states_vote_month_check
  CHECK (vote_month ~ '^\d{4}-(0[1-9]|1[0-2])$');
ALTER TABLE public.vote_threshold_notification_states DROP CONSTRAINT IF EXISTS vote_threshold_notification_states_pkey;
ALTER TABLE public.vote_threshold_notification_states ADD PRIMARY KEY (club_id, user_id, vote_month);
DROP INDEX IF EXISTS public.vote_threshold_notification_states_open_idx;
CREATE INDEX IF NOT EXISTS vote_threshold_notification_states_open_idx
  ON public.vote_threshold_notification_states(club_id, vote_month) WHERE notification_open;

DROP FUNCTION IF EXISTS public.claim_vote_threshold_notifications(TEXT, UUID);
DROP FUNCTION IF EXISTS public.open_vote_threshold_notification(TEXT);
DROP FUNCTION IF EXISTS public.complete_vote_threshold_notification(TEXT);

-- Recipients: the club's other active members who have at least three games in this club's pool
-- that they have not voted on yet.
CREATE OR REPLACE FUNCTION public.claim_vote_threshold_notifications(
  target_club_id UUID,
  target_vote_month TEXT,
  source_user_id UUID
)
RETURNS TABLE (recipient_user_id UUID, notification_sequence INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF target_vote_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'invalid vote month' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  WITH pool AS (
    SELECT DISTINCT game_id FROM public.votes WHERE club_id = target_club_id AND vote_month = target_vote_month
  ), eligible AS (
    SELECT member.user_id
    FROM public.club_memberships AS member
    WHERE member.club_id = target_club_id
      AND member.status = 'active'
      AND member.user_id <> source_user_id
      AND (
        SELECT count(*) FROM pool
        WHERE NOT EXISTS (
          SELECT 1 FROM public.votes AS mine
          WHERE mine.club_id = target_club_id AND mine.vote_month = target_vote_month
            AND mine.game_id = pool.game_id AND mine.user_id = member.user_id
        )
      ) >= 3
  )
  INSERT INTO public.vote_threshold_notification_states AS state
    (club_id, user_id, vote_month, notification_open, notification_sequence, notified_at, opened_at, updated_at)
  SELECT target_club_id, eligible.user_id, target_vote_month, TRUE, 1, NOW(), NULL, NOW() FROM eligible
  ON CONFLICT (club_id, user_id, vote_month) DO UPDATE
    SET notification_open = TRUE,
        notification_sequence = state.notification_sequence + 1,
        notified_at = NOW(),
        opened_at = NULL,
        updated_at = NOW()
    WHERE state.notification_open = FALSE
  RETURNING state.user_id, state.notification_sequence;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_vote_threshold_notification(target_club_id UUID, target_vote_month TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.club_role(target_club_id) IS NULL THEN
    RAISE EXCEPTION 'membership required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.vote_threshold_notification_states
  SET opened_at = COALESCE(opened_at, NOW()), updated_at = NOW()
  WHERE club_id = target_club_id AND user_id = auth.uid() AND vote_month = target_vote_month AND notification_open;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_vote_threshold_notification(target_club_id UUID, target_vote_month TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.club_role(target_club_id) IS NULL THEN
    RAISE EXCEPTION 'membership required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.vote_threshold_notification_states AS state
  SET notification_open = FALSE, opened_at = NULL, updated_at = NOW()
  WHERE state.club_id = target_club_id
    AND state.user_id = auth.uid()
    AND state.vote_month = target_vote_month
    AND state.notification_open
    AND state.opened_at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.votes AS vote
      WHERE vote.club_id = target_club_id AND vote.user_id = auth.uid()
        AND vote.vote_month = target_vote_month AND vote.created_at >= state.opened_at
    );
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_vote_threshold_notifications(UUID, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.open_vote_threshold_notification(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_vote_threshold_notification(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_vote_threshold_notifications(UUID, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.open_vote_threshold_notification(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_vote_threshold_notification(UUID, TEXT) TO authenticated;

COMMIT;

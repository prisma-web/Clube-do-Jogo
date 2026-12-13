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
    IF FOUND THEN
      RETURN expected_previous_leader_id IS NOT NULL
        AND expected_previous_leader_id IS DISTINCT FROM new_leader_id
        AND new_leader_id IS NOT NULL;
    END IF;
    SELECT value_uuid INTO stored_leader_id FROM public.push_notification_states WHERE state_key = key FOR UPDATE;
    IF NOT FOUND THEN
      RETURN FALSE;
    END IF;
  END IF;
  IF stored_leader_id IS NOT DISTINCT FROM new_leader_id THEN
    RETURN FALSE;
  END IF;
  UPDATE public.push_notification_states SET value_uuid = new_leader_id, updated_at = NOW() WHERE state_key = key;
  RETURN stored_leader_id IS NOT NULL AND new_leader_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_ranking_leader_notification(UUID, TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ranking_leader_notification(UUID, TEXT, UUID, UUID) TO service_role;

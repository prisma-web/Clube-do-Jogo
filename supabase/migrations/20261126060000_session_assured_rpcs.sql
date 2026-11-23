-- Definer RPCs callable by members must enforce session assurance like table RLS does
-- (security audit: "Native push registration bypasses MFA").
--
-- register_native_push_installation, unlink_native_push_installation and
-- acknowledge_reward_grant checked only auth.uid(). A password-only (aal1) token of an
-- account with a verified TOTP factor, or a token of a revoked session, could link its own
-- Expo token to the victim and receive the victim's club notifications. Bodies below are
-- the current definitions (20260910143000_native_push_delivery.sql and legacy
-- migration_rewards.sql) with one added guard: session_assured(), raising 42501 like other guards.
-- Rule for future definer RPCs callable by authenticated: start with session_assured()
-- or club_role()/my_club_ids() (which include it).
BEGIN;

CREATE OR REPLACE FUNCTION public.register_native_push_installation(target_installation_id text, target_expo_push_token text, target_project_id text, target_platform text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_user_id UUID := auth.uid();
  existing_installation public.native_push_installations%ROWTYPE;
  saved_installation public.native_push_installations%ROWTYPE;
  token_owner public.native_push_installations%ROWTYPE;
  was_rotated BOOLEAN := FALSE;
  was_transferred BOOLEAN := FALSE;
BEGIN
  IF current_user_id IS NULL OR NOT public.session_assured() THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF length(target_installation_id) < 8 OR length(target_installation_id) > 200 THEN
    RAISE EXCEPTION 'invalid installation id' USING ERRCODE = '22023';
  END IF;
  IF target_expo_push_token !~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{10,}\]$' THEN
    RAISE EXCEPTION 'invalid expo push token' USING ERRCODE = '22023';
  END IF;
  IF target_project_id = '' OR target_platform NOT IN ('android', 'ios') THEN
    RAISE EXCEPTION 'invalid native push metadata' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(target_installation_id, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(target_project_id || ':' || target_expo_push_token, 0));

  SELECT * INTO existing_installation
  FROM public.native_push_installations
  WHERE installation_id = target_installation_id
  FOR UPDATE;

  IF FOUND THEN
    was_rotated := existing_installation.expo_push_token IS DISTINCT FROM target_expo_push_token
      OR existing_installation.project_id IS DISTINCT FROM target_project_id;
    was_transferred := existing_installation.user_id IS DISTINCT FROM current_user_id;
  END IF;

  SELECT * INTO token_owner
  FROM public.native_push_installations
  WHERE project_id = target_project_id
    AND expo_push_token = target_expo_push_token
    AND active
    AND installation_id <> target_installation_id
  FOR UPDATE;

  IF FOUND THEN
    was_transferred := was_transferred OR token_owner.user_id IS DISTINCT FROM current_user_id;
    UPDATE public.native_push_installations
    SET active = FALSE, unlinked_at = NOW(), updated_at = NOW()
    WHERE id = token_owner.id;
    UPDATE public.native_push_deliveries
    SET status = 'cancelled',
        lease_id = NULL,
        lease_expires_at = NULL,
        updated_at = NOW()
    WHERE installation_id = token_owner.id
      AND status IN ('pending', 'sending', 'ticketed', 'retry');
  END IF;

  INSERT INTO public.native_push_installations (
    installation_id,
    user_id,
    expo_push_token,
    project_id,
    platform,
    active,
    linked_at,
    unlinked_at,
    updated_at
  )
  VALUES (
    target_installation_id,
    current_user_id,
    target_expo_push_token,
    target_project_id,
    target_platform,
    TRUE,
    NOW(),
    NULL,
    NOW()
  )
  ON CONFLICT (installation_id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    expo_push_token = EXCLUDED.expo_push_token,
    project_id = EXCLUDED.project_id,
    platform = EXCLUDED.platform,
    active = TRUE,
    linked_at = NOW(),
    unlinked_at = NULL,
    updated_at = NOW()
  RETURNING * INTO saved_installation;

  UPDATE public.native_push_deliveries
  SET status = 'cancelled',
      lease_id = NULL,
      lease_expires_at = NULL,
      updated_at = NOW()
  WHERE installation_id = saved_installation.id
    AND recipient_user_id <> current_user_id
    AND status IN ('pending', 'sending', 'ticketed', 'retry');

  RETURN jsonb_build_object(
    'installation', jsonb_build_object(
      'installationId', saved_installation.installation_id,
      'projectId', saved_installation.project_id,
      'platform', saved_installation.platform,
      'linkedAt', saved_installation.linked_at
    ),
    'rotated', was_rotated,
    'transferred', was_transferred
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.unlink_native_push_installation(target_installation_id text, expected_expo_push_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_user_id UUID := auth.uid();
  changed_count INTEGER;
BEGIN
  IF current_user_id IS NULL OR NOT public.session_assured() THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.native_push_installations
  SET active = FALSE, unlinked_at = NOW(), updated_at = NOW()
  WHERE installation_id = target_installation_id
    AND expo_push_token = expected_expo_push_token
    AND user_id = current_user_id
    AND active;
  GET DIAGNOSTICS changed_count = ROW_COUNT;

  UPDATE public.native_push_deliveries d
  SET status = 'cancelled',
      lease_id = NULL,
      lease_expires_at = NULL,
      updated_at = NOW()
  FROM public.native_push_installations i
  WHERE d.installation_id = i.id
    AND i.installation_id = target_installation_id
    AND i.expo_push_token = expected_expo_push_token
    AND i.user_id = current_user_id
    AND NOT i.active
    AND d.status IN ('pending', 'sending', 'ticketed', 'retry');

  RETURN changed_count = 1;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.acknowledge_reward_grant(target_grant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.session_assured() THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.user_reward_grants
  SET seen_at = COALESCE(seen_at, NOW())
  WHERE id = target_grant_id AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recompensa não encontrada';
  END IF;
END;
$function$
;

COMMIT;

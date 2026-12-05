-- ci: destructive-approved narrows the votes read policy (others' votes of a hidden secret ballot stop being readable) and re-creates the notification kind check with one more kind; no data change
BEGIN;

ALTER TABLE public.club_settings ADD COLUMN IF NOT EXISTS secret_voting boolean NOT NULL DEFAULT false;
ALTER TABLE public.club_settings ADD COLUMN IF NOT EXISTS votes_revealed_cycle uuid REFERENCES public.club_cycles(id) ON DELETE SET NULL;
GRANT UPDATE (secret_voting) ON public.club_settings TO authenticated;

CREATE OR REPLACE FUNCTION private.reset_vote_reveal() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.secret_voting IS DISTINCT FROM OLD.secret_voting THEN
  NEW.votes_revealed_cycle = NULL;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS reset_vote_reveal ON public.club_settings;
CREATE TRIGGER reset_vote_reveal BEFORE UPDATE OF secret_voting ON public.club_settings
 FOR EACH ROW EXECUTE FUNCTION private.reset_vote_reveal();

CREATE OR REPLACE FUNCTION private.club_vote_state(target_club uuid, target_vote_month text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE
  WHEN NOT coalesce((SELECT s.secret_voting FROM club_settings s WHERE s.club_id = target_club), false) THEN 'open'
  WHEN c.id IS NULL THEN 'open'
  WHEN c.id = (SELECT s.votes_revealed_cycle FROM club_settings s WHERE s.club_id = target_club) THEN 'revealed'
  ELSE 'hidden' END
 FROM (SELECT 1) one
 LEFT JOIN club_cycles c ON c.club_id = target_club AND c.status = 'active'
  AND target_vote_month ~ '^\d{4}-(0[1-9]|1[0-2])$'
  AND c.month = to_char(to_date(target_vote_month || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM');
$$;

CREATE OR REPLACE FUNCTION private.hidden_vote_keys() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(c.club_id::text || ':' || to_char(to_date(c.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM')),
   '{}'::text[])
 FROM club_cycles c
 JOIN club_settings s ON s.club_id = c.club_id
 WHERE c.status = 'active' AND s.secret_voting AND s.votes_revealed_cycle IS DISTINCT FROM c.id
   AND c.club_id = ANY (my_club_ids());
$$;

REVOKE ALL ON FUNCTION private.club_vote_state(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.hidden_vote_keys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.club_vote_state(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.hidden_vote_keys() TO authenticated, service_role;

ALTER POLICY club_read ON public.votes USING (
 club_id = ANY ((SELECT public.my_club_ids())::uuid[])
 AND (user_id = (SELECT auth.uid())
  OR NOT ((club_id::text || ':' || vote_month) = ANY ((SELECT private.hidden_vote_keys())::text[]))));

CREATE OR REPLACE FUNCTION private.guard_revealed_votes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE target votes;
BEGIN
 IF current_user <> 'authenticated' THEN
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
 END IF;
 target = CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
 IF private.club_vote_state(target.club_id, target.vote_month) = 'revealed' THEN
  RAISE EXCEPTION 'votes_revealed' USING ERRCODE = 'P0001',
   HINT = 'Os votos foram revelados e estão trancados. Um administrador pode escondê-los de novo para liberar as mudanças.';
 END IF;
 RETURN target;
END $$;
DROP TRIGGER IF EXISTS guard_revealed_votes ON public.votes;
CREATE TRIGGER guard_revealed_votes BEFORE INSERT OR UPDATE OR DELETE ON public.votes
 FOR EACH ROW EXECUTE FUNCTION private.guard_revealed_votes();

CREATE OR REPLACE FUNCTION public.club_vote_privacy(target_club uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE active club_cycles; secret boolean; revealed uuid;
BEGIN
 IF auth.uid() IS NULL OR club_role(target_club) IS NULL THEN
  RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501';
 END IF;
 SELECT s.secret_voting, s.votes_revealed_cycle INTO secret, revealed FROM club_settings s WHERE s.club_id = target_club;
 SELECT c.* INTO active FROM club_cycles c WHERE c.club_id = target_club AND c.status = 'active';
 RETURN jsonb_build_object(
  'secret', coalesce(secret, false),
  'cycle_id', active.id,
  'vote_month', CASE WHEN active.id IS NULL THEN NULL
   ELSE to_char(to_date(active.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM') END,
  'state', CASE WHEN NOT coalesce(secret, false) OR active.id IS NULL THEN 'open'
   WHEN revealed = active.id THEN 'revealed' ELSE 'hidden' END);
END $$;
REVOKE ALL ON FUNCTION public.club_vote_privacy(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_vote_privacy(uuid) TO authenticated, service_role;

ALTER TABLE public.user_notifications DROP CONSTRAINT IF EXISTS user_notifications_kind_check;
ALTER TABLE public.user_notifications ADD CONSTRAINT user_notifications_kind_check CHECK (kind IN (
 'meeting_proposed', 'meeting_created', 'meeting_scheduled', 'meeting_changed', 'meeting_cancelled', 'meeting_rsvp_reminder',
 'meeting_reminder', 'message_reply', 'message_mention', 'message_new', 'cycle_started', 'invite_accepted', 'ranking_leader',
 'vote_threshold', 'follow_request', 'follow_accepted', 'votes_revealed'));

CREATE OR REPLACE FUNCTION public.set_club_votes_revealed(target_club uuid, revealed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE settings club_settings; active club_cycles; club clubs; actor_name text; was_revealed boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF coalesce(club_role(target_club), '') NOT IN ('owner', 'admin') THEN
  RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
 END IF;
 IF revealed IS NULL THEN
  RAISE EXCEPTION 'Invalid reveal state' USING ERRCODE = '22023';
 END IF;
 SELECT s.* INTO settings FROM club_settings s WHERE s.club_id = target_club FOR UPDATE;
 IF NOT coalesce(settings.secret_voting, false) THEN
  RAISE EXCEPTION 'secret_voting_off' USING ERRCODE = 'P0001', HINT = 'Ative o voto secreto nas configurações do clube primeiro.';
 END IF;
 SELECT c.* INTO active FROM club_cycles c WHERE c.club_id = target_club AND c.status = 'active';
 IF active.id IS NULL THEN
  RAISE EXCEPTION 'cycle_closed' USING ERRCODE = 'P0001', HINT = 'Este ciclo não está aberto.';
 END IF;
 was_revealed = settings.votes_revealed_cycle IS NOT DISTINCT FROM active.id;
 IF was_revealed <> revealed THEN
  UPDATE club_settings SET votes_revealed_cycle = CASE WHEN revealed THEN active.id END WHERE club_id = target_club;
  INSERT INTO club_audit_events (club_id, actor_id, action, payload)
  VALUES (target_club, auth.uid(), CASE WHEN revealed THEN 'votes.reveal' ELSE 'votes.hide' END,
   jsonb_build_object('cycle_id', active.id));
  IF revealed AND NOT EXISTS (
   SELECT 1 FROM user_notifications n
   WHERE n.club_id = target_club AND n.kind = 'votes_revealed' AND n.payload->>'cycle_id' = active.id::text
     AND n.created_at > now() - interval '15 minutes') THEN
   SELECT c.* INTO club FROM clubs c WHERE c.id = target_club;
   SELECT p.name INTO actor_name FROM profiles p WHERE p.id = auth.uid();
   PERFORM notify_users(club_member_ids(target_club), target_club, 'votes_revealed', auth.uid(),
    jsonb_build_object('cycle_id', active.id, 'month', active.month, 'club_name', club.name, 'club_slug', club.slug,
      'actor_name', actor_name),
    '/c/' || club.slug || '/ranking',
    'Votos revelados · ' || club.name,
    coalesce(nullif(split_part(actor_name, ' ', 1), ''), 'Um administrador') || ' revelou a votação. Veja como ficou o ranking.',
    'votes-revealed:' || active.id || ':' || floor(extract(epoch FROM clock_timestamp()))::bigint);
  END IF;
 END IF;
 RETURN jsonb_build_object('secret', true, 'cycle_id', active.id,
  'vote_month', to_char(to_date(active.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM'),
  'state', CASE WHEN revealed THEN 'revealed' ELSE 'hidden' END);
END $$;
REVOKE ALL ON FUNCTION public.set_club_votes_revealed(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_votes_revealed(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION private.secret_ballot_games(target_club uuid, target_vote_month text)
RETURNS TABLE (game_id uuid, added_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT v.game_id, min(v.created_at)
 FROM votes v
 WHERE club_role(target_club) IS NOT NULL
   AND v.club_id = target_club AND v.vote_month = target_vote_month
   AND v.choice IN ('would_play', 'neutral', 'would_not_play')
 GROUP BY v.game_id;
$$;
REVOKE ALL ON FUNCTION private.secret_ballot_games(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.secret_ballot_games(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.club_ranking(target_club uuid, vote_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
 me uuid := auth.uid();
 target_month text := club_ranking.vote_month;
 voting_key text;
 privacy text;
 result jsonb;
BEGIN
 IF me IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF target_club IS NULL OR target_month IS NULL OR target_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
  RAISE EXCEPTION 'Invalid ranking month' USING ERRCODE = '22023';
 END IF;
 voting_key := to_char(to_date(target_month || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM');
 privacy := private.club_vote_state(target_club, target_month);

 IF privacy = 'hidden' THEN
  WITH ballot AS (
   SELECT b.game_id, b.added_at FROM private.secret_ballot_games(target_club, target_month) b
  ), mine AS (
   SELECT v.game_id, v.choice, v.reason, v.reason_text
   FROM votes v
   WHERE v.club_id = target_club AND v.vote_month = target_month AND v.user_id = me
     AND v.choice IN ('would_play', 'neutral', 'would_not_play')
  ), members AS (
   SELECT m.user_id FROM club_memberships m WHERE m.club_id = target_club AND m.status = 'active'
  ), done AS (
   SELECT p.game_id, p.user_id, p.finished_at
   FROM game_progress p
   WHERE p.status = 'finished'
     AND p.game_id IN (SELECT ballot.game_id FROM ballot)
     AND p.user_id IN (SELECT members.user_id FROM members)
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
     ELSE jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END AS card
   FROM (SELECT me AS id UNION SELECT done.user_id FROM done) u
   LEFT JOIN profiles pr ON pr.id = u.id
  ), completions AS (
   SELECT d.game_id, count(*) AS n, bool_or(d.user_id = me) AS by_me,
    jsonb_agg(pe.card ORDER BY d.finished_at NULLS LAST, d.user_id) AS people
   FROM done d JOIN people pe ON pe.id = d.user_id
   GROUP BY d.game_id
  )
  SELECT jsonb_build_object('mode', 'live', 'privacy', privacy, 'items', coalesce(jsonb_agg(jsonb_build_object(
    'game', jsonb_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'added_at', b.added_at,
    'would_play', CASE WHEN mn.choice = 'would_play'
      THEN jsonb_build_array(mc.card || jsonb_build_object('reason', mn.reason, 'reasonText', mn.reason_text)) ELSE '[]'::jsonb END,
    'neutral', CASE WHEN mn.choice = 'neutral'
      THEN jsonb_build_array(mc.card || jsonb_build_object('reason', NULL, 'reasonText', NULL)) ELSE '[]'::jsonb END,
    'would_not_play', CASE WHEN mn.choice = 'would_not_play'
      THEN jsonb_build_array(mc.card || jsonb_build_object('reason', mn.reason, 'reasonText', mn.reason_text)) ELSE '[]'::jsonb END,
    'would_play_count', CASE WHEN mn.choice = 'would_play' THEN 1 ELSE 0 END,
    'neutral_count', CASE WHEN mn.choice = 'neutral' THEN 1 ELSE 0 END,
    'would_not_play_count', CASE WHEN mn.choice = 'would_not_play' THEN 1 ELSE 0 END,
    'points', 0,
    'completed_by', coalesce(c.people, '[]'::jsonb),
    'completed_count', coalesce(c.n, 0),
    'completed_by_me', coalesce(c.by_me, false),
    'my_choice', mn.choice,
    'my_reason', mn.reason,
    'my_reason_text', mn.reason_text,
    'in_backlog', EXISTS (SELECT 1 FROM backlogs bl WHERE bl.user_id = me AND bl.game_id = g.id)
   ) ORDER BY g.title, g.id), '[]'::jsonb))
  INTO result
  FROM ballot b
  JOIN games g ON g.id = b.game_id
  LEFT JOIN mine mn ON mn.game_id = b.game_id
  LEFT JOIN people mc ON mc.id = me
  LEFT JOIN completions c ON c.game_id = b.game_id;
 ELSIF EXISTS (SELECT 1 FROM club_cycles c WHERE c.club_id = target_club AND c.month = voting_key AND c.status = 'active') THEN
  WITH cv AS (
   SELECT v.id, v.game_id, v.user_id, v.choice, v.reason, v.reason_text, v.created_at
   FROM votes v
   WHERE v.club_id = target_club AND v.vote_month = target_month AND v.choice IN ('would_play', 'neutral', 'would_not_play')
  ), members AS (
   SELECT m.user_id FROM club_memberships m WHERE m.club_id = target_club AND m.status = 'active'
  ), done AS (
   SELECT p.game_id, p.user_id, p.finished_at
   FROM game_progress p
   WHERE p.status = 'finished'
     AND p.game_id IN (SELECT cv.game_id FROM cv)
     AND p.user_id IN (SELECT members.user_id FROM members)
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
     ELSE jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END AS card
   FROM (SELECT cv.user_id AS id FROM cv UNION SELECT done.user_id FROM done) u
   LEFT JOIN profiles pr ON pr.id = u.id
  ), per_game AS (
   SELECT cv.game_id,
    min(cv.created_at) AS added_at,
    count(*) FILTER (WHERE cv.choice = 'would_play') AS yes,
    count(*) FILTER (WHERE cv.choice = 'neutral') AS neutral,
    count(*) FILTER (WHERE cv.choice = 'would_not_play') AS no,
    coalesce(jsonb_agg(pe.card || jsonb_build_object('reason', cv.reason, 'reasonText', cv.reason_text) ORDER BY cv.created_at, cv.id)
     FILTER (WHERE cv.choice = 'would_play'), '[]'::jsonb) AS would_play,
    coalesce(jsonb_agg(pe.card || jsonb_build_object('reason', NULL, 'reasonText', NULL) ORDER BY cv.created_at, cv.id)
     FILTER (WHERE cv.choice = 'neutral'), '[]'::jsonb) AS neutral_people,
    coalesce(jsonb_agg(pe.card || jsonb_build_object('reason', cv.reason, 'reasonText', cv.reason_text) ORDER BY cv.created_at, cv.id)
     FILTER (WHERE cv.choice = 'would_not_play'), '[]'::jsonb) AS would_not_play,
    (array_agg(jsonb_build_object('choice', cv.choice, 'reason', cv.reason, 'reason_text', cv.reason_text)) FILTER (WHERE cv.user_id = me))[1] AS mine
   FROM cv JOIN people pe ON pe.id = cv.user_id
   GROUP BY cv.game_id
  ), completions AS (
   SELECT d.game_id, count(*) AS n, bool_or(d.user_id = me) AS by_me,
    jsonb_agg(pe.card ORDER BY d.finished_at NULLS LAST, d.user_id) AS people
   FROM done d JOIN people pe ON pe.id = d.user_id
   GROUP BY d.game_id
  )
  SELECT jsonb_build_object('mode', 'live', 'privacy', privacy, 'items', coalesce(jsonb_agg(jsonb_build_object(
    'game', jsonb_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'added_at', pg.added_at,
    'would_play', pg.would_play,
    'neutral', pg.neutral_people,
    'would_not_play', pg.would_not_play,
    'would_play_count', pg.yes,
    'neutral_count', pg.neutral,
    'would_not_play_count', pg.no,
    'points', pg.yes - pg.no,
    'completed_by', coalesce(c.people, '[]'::jsonb),
    'completed_count', coalesce(c.n, 0),
    'completed_by_me', coalesce(c.by_me, false),
    'my_choice', pg.mine->>'choice',
    'my_reason', pg.mine->>'reason',
    'my_reason_text', pg.mine->>'reason_text',
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = g.id)
   ) ORDER BY pg.yes - pg.no DESC, pg.yes DESC, pg.no, g.title), '[]'::jsonb))
  INTO result
  FROM per_game pg
  JOIN games g ON g.id = pg.game_id
  LEFT JOIN completions c ON c.game_id = pg.game_id;
 ELSE
  WITH snaps AS (
   SELECT s.* FROM ranking_snapshots s WHERE s.club_id = target_club AND s.voting_month = voting_key
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
     ELSE jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END AS card
   FROM (
    SELECT DISTINCT x.id
    FROM snaps, unnest(snaps.would_play_user_ids || snaps.neutral_user_ids || snaps.would_not_play_user_ids
                       || snaps.completed_user_ids || snaps.voter_ids) AS x(id)
   ) u
   LEFT JOIN profiles pr ON pr.id = u.id
  )
  SELECT jsonb_build_object('mode', 'snapshot', 'privacy', 'open', 'items', coalesce(jsonb_agg(jsonb_build_object(
    'game', jsonb_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'position', s.position,
    'added_at', s.finalized_at,
    'would_play', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.would_play_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'neutral', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.neutral_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'would_not_play', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.would_not_play_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'voters', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.voter_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'completed_by', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.completed_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'would_play_count', s.would_play_count,
    'neutral_count', s.neutral_count,
    'would_not_play_count', s.would_not_play_count,
    'points', s.would_play_count - s.would_not_play_count,
    'vote_count', s.vote_count,
    'completed_count', s.completed_count,
    'completed_by_me', me = ANY (s.completed_user_ids),
    'playtime_points', s.playtime_points,
    'rating_multiplier', s.rating_multiplier,
    'legacy_total_points', coalesce(s.legacy_total_points, s.total_points),
    'my_choice', CASE WHEN me = ANY (s.would_play_user_ids) THEN 'would_play'
                      WHEN me = ANY (s.neutral_user_ids) THEN 'neutral'
                      WHEN me = ANY (s.would_not_play_user_ids) THEN 'would_not_play' END,
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = s.game_id)
   ) ORDER BY s.position, g.title), '[]'::jsonb))
  INTO result
  FROM snaps s
  JOIN games g ON g.id = s.game_id;
 END IF;

 RETURN result;
END $function$;

COMMIT;

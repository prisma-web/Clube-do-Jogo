BEGIN;

CREATE TABLE IF NOT EXISTS private.club_vote_tallies (
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
 vote_month text NOT NULL,
 game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
 would_play integer NOT NULL DEFAULT 0,
 neutral integer NOT NULL DEFAULT 0,
 would_not_play integer NOT NULL DEFAULT 0,
 added_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (club_id, vote_month, game_id)
);
ALTER TABLE private.club_vote_tallies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.club_vote_tallies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON private.club_vote_tallies TO service_role;
CREATE INDEX IF NOT EXISTS club_vote_tallies_recent ON private.club_vote_tallies (club_id, vote_month, updated_at);

CREATE OR REPLACE FUNCTION private.tally_vote() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.choice IN ('would_play', 'neutral', 'would_not_play') THEN
  UPDATE private.club_vote_tallies t SET
   would_play = t.would_play - (OLD.choice = 'would_play')::int,
   neutral = t.neutral - (OLD.choice = 'neutral')::int,
   would_not_play = t.would_not_play - (OLD.choice = 'would_not_play')::int,
   added_at = CASE WHEN t.added_at IS NOT DISTINCT FROM OLD.created_at THEN NULL ELSE t.added_at END,
   updated_at = now()
  WHERE t.club_id = OLD.club_id AND t.vote_month = OLD.vote_month AND t.game_id = OLD.game_id;
 END IF;
 IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.choice IN ('would_play', 'neutral', 'would_not_play') THEN
  INSERT INTO private.club_vote_tallies AS t (club_id, vote_month, game_id, would_play, neutral, would_not_play, added_at)
  VALUES (NEW.club_id, NEW.vote_month, NEW.game_id, (NEW.choice = 'would_play')::int, (NEW.choice = 'neutral')::int,
   (NEW.choice = 'would_not_play')::int, NEW.created_at)
  ON CONFLICT (club_id, vote_month, game_id) DO UPDATE SET
   would_play = t.would_play + excluded.would_play,
   neutral = t.neutral + excluded.neutral,
   would_not_play = t.would_not_play + excluded.would_not_play,
   added_at = CASE WHEN t.added_at IS NULL THEN excluded.added_at ELSE least(t.added_at, excluded.added_at) END,
   updated_at = now();
 END IF;
 IF TG_OP IN ('UPDATE', 'DELETE') THEN
  UPDATE private.club_vote_tallies t
  SET added_at = (SELECT min(v.created_at) FROM votes v
    WHERE v.club_id = OLD.club_id AND v.vote_month = OLD.vote_month AND v.game_id = OLD.game_id
      AND v.choice IN ('would_play', 'neutral', 'would_not_play'))
  WHERE t.club_id = OLD.club_id AND t.vote_month = OLD.vote_month AND t.game_id = OLD.game_id AND t.added_at IS NULL;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.tally_vote() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tally_vote ON public.votes;
CREATE TRIGGER tally_vote AFTER INSERT OR DELETE OR UPDATE OF choice, game_id, club_id, vote_month ON public.votes
 FOR EACH ROW EXECUTE FUNCTION private.tally_vote();

INSERT INTO private.club_vote_tallies AS t (club_id, vote_month, game_id, would_play, neutral, would_not_play, added_at)
SELECT v.club_id, v.vote_month, v.game_id,
 count(*) FILTER (WHERE v.choice = 'would_play'),
 count(*) FILTER (WHERE v.choice = 'neutral'),
 count(*) FILTER (WHERE v.choice = 'would_not_play'),
 min(v.created_at)
FROM public.votes v
WHERE v.choice IN ('would_play', 'neutral', 'would_not_play')
GROUP BY v.club_id, v.vote_month, v.game_id
ON CONFLICT (club_id, vote_month, game_id) DO UPDATE SET
 would_play = excluded.would_play, neutral = excluded.neutral, would_not_play = excluded.would_not_play,
 added_at = excluded.added_at, updated_at = now();

DROP TRIGGER IF EXISTS metric_vote_cast ON public.votes;

CREATE OR REPLACE FUNCTION private.refresh_vote_metrics() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
 INSERT INTO product_daily_metrics (day, event, count)
 SELECT d.day, 'vote_cast', (SELECT count(*) FROM votes v
   WHERE v.created_at >= d.day::timestamp AT TIME ZONE 'UTC' AND v.created_at < (d.day + 1)::timestamp AT TIME ZONE 'UTC')
 FROM (SELECT (now() AT TIME ZONE 'UTC')::date - n AS day FROM generate_series(0, 1) n) d
 ON CONFLICT (day, event) DO UPDATE SET count = greatest(product_daily_metrics.count, excluded.count);
$$;
REVOKE ALL ON FUNCTION private.refresh_vote_metrics() FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS votes_created_at_idx ON public.votes (created_at);

CREATE OR REPLACE FUNCTION private.ballot_leader(target_club uuid, target_vote_month text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT t.game_id FROM private.club_vote_tallies t JOIN games g ON g.id = t.game_id
 WHERE t.club_id = target_club AND t.vote_month = target_vote_month AND t.would_play + t.neutral + t.would_not_play > 0
 ORDER BY t.would_play - t.would_not_play DESC, t.would_play DESC, t.would_not_play, g.title, g.id
 LIMIT 1;
$$;
REVOKE ALL ON FUNCTION private.ballot_leader(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.ballot_outcome(target_club uuid, target_vote_month text, target_game uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); privacy text; mine votes; tally private.club_vote_tallies;
BEGIN
 IF me IS NULL OR NOT EXISTS (SELECT 1 FROM club_memberships m
   WHERE m.club_id = target_club AND m.user_id = me AND m.status = 'active') THEN
  RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501';
 END IF;
 privacy := private.club_vote_state(target_club, target_vote_month);
 SELECT v.* INTO mine FROM votes v
 WHERE v.club_id = target_club AND v.vote_month = target_vote_month AND v.game_id = target_game AND v.user_id = me;
 IF privacy = 'hidden' THEN
  RETURN jsonb_build_object('game_id', target_game, 'vote_month', target_vote_month, 'privacy', privacy,
   'my_choice', mine.choice, 'counts', NULL, 'leader_id', NULL);
 END IF;
 SELECT t.* INTO tally FROM private.club_vote_tallies t
 WHERE t.club_id = target_club AND t.vote_month = target_vote_month AND t.game_id = target_game;
 RETURN jsonb_build_object('game_id', target_game, 'vote_month', target_vote_month, 'privacy', privacy,
  'my_choice', mine.choice,
  'counts', jsonb_build_object('would_play', coalesce(tally.would_play, 0), 'neutral', coalesce(tally.neutral, 0),
    'would_not_play', coalesce(tally.would_not_play, 0)),
  'leader_id', private.ballot_leader(target_club, target_vote_month));
END $$;
REVOKE ALL ON FUNCTION private.ballot_outcome(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.ballot_outcome(uuid, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cast_vote(target_club uuid, target_vote_month text, target_game uuid,
  target_choice text DEFAULT NULL, target_reason text DEFAULT NULL, target_reason_text text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF target_choice IS NULL THEN
  DELETE FROM votes v
  WHERE v.club_id = target_club AND v.user_id = me AND v.game_id = target_game AND v.vote_month = target_vote_month;
 ELSE
  INSERT INTO votes AS v (club_id, user_id, game_id, vote_month, choice, reason, reason_text)
  VALUES (target_club, me, target_game, target_vote_month, target_choice,
   CASE WHEN target_choice = 'would_not_play' THEN nullif(target_reason, '') END,
   CASE WHEN target_choice = 'would_not_play' THEN nullif(btrim(target_reason_text), '') END)
  ON CONFLICT (club_id, user_id, game_id, vote_month) DO UPDATE
   SET choice = excluded.choice, reason = excluded.reason, reason_text = excluded.reason_text;
 END IF;
 RETURN private.ballot_outcome(target_club, target_vote_month, target_game);
END $$;
REVOKE ALL ON FUNCTION public.cast_vote(uuid, text, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cast_vote(uuid, text, uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_pending_votes() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL THEN
  RETURN '[]'::jsonb;
 END IF;
 RETURN (
  SELECT coalesce(jsonb_agg(jsonb_build_object('club_id', x.id, 'club_name', x.name, 'club_slug', x.slug,
    'vote_month', x.vote_month, 'pending', x.total - x.mine, 'total', x.total) ORDER BY x.name), '[]'::jsonb)
  FROM (
   SELECT c.id, c.name, c.slug, m.vote_month,
    (SELECT count(*) FROM private.club_vote_tallies t
     WHERE t.club_id = c.id AND t.vote_month = m.vote_month AND t.would_play + t.neutral + t.would_not_play > 0) AS total,
    (SELECT count(*) FROM votes v
     WHERE v.club_id = c.id AND v.vote_month = m.vote_month AND v.user_id = me
       AND v.choice IN ('would_play', 'neutral', 'would_not_play')) AS mine
   FROM clubs c
   JOIN club_cycles cc ON cc.club_id = c.id AND cc.status = 'active'
   CROSS JOIN LATERAL (SELECT to_char(to_date(cc.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM') AS vote_month) m
   WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
     AND private.club_vote_state(c.id, m.vote_month) <> 'revealed'
  ) x
  WHERE x.total > x.mine);
END $$;
REVOKE ALL ON FUNCTION public.my_pending_votes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_pending_votes() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_ranking(target_club uuid, vote_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
 me uuid := auth.uid();
 target_month text := club_ranking.vote_month;
 voting_key text;
 privacy text;
 readable uuid[];
 result jsonb;
BEGIN
 IF me IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF target_club IS NULL OR target_month IS NULL OR target_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
  RAISE EXCEPTION 'Invalid ranking month' USING ERRCODE = '22023';
 END IF;
 IF club_role(target_club) IS NULL THEN
  RETURN jsonb_build_object('mode', 'snapshot', 'privacy', 'open', 'items', '[]'::jsonb);
 END IF;
 voting_key := to_char(to_date(target_month || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM');
 privacy := private.club_vote_state(target_club, target_month);
 readable := visible_profile_ids();

 IF privacy = 'hidden' THEN
  WITH ballot AS (
   SELECT t.game_id, t.added_at FROM private.club_vote_tallies t
   WHERE t.club_id = target_club AND t.vote_month = target_month AND t.would_play + t.neutral + t.would_not_play > 0
  ), mine AS (
   SELECT v.game_id, v.choice, v.reason, v.reason_text
   FROM votes v
   WHERE v.club_id = target_club AND v.vote_month = target_month AND v.user_id = me
     AND v.choice IN ('would_play', 'neutral', 'would_not_play')
  ), done AS (
   SELECT p.game_id, p.user_id, p.finished_at
   FROM game_progress p
   JOIN club_memberships m ON m.club_id = target_club AND m.status = 'active' AND m.user_id = p.user_id
   WHERE p.status = 'finished' AND p.game_id IN (SELECT ballot.game_id FROM ballot)
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL OR NOT (pr.id = ANY (readable)) THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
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
  WITH tally AS (
   SELECT t.game_id, t.added_at, t.would_play AS yes, t.neutral, t.would_not_play AS no
   FROM private.club_vote_tallies t
   WHERE t.club_id = target_club AND t.vote_month = target_month AND t.would_play + t.neutral + t.would_not_play > 0
  ), cv AS (
   SELECT v.id, v.game_id, v.user_id, v.choice, v.reason, v.reason_text, v.created_at
   FROM votes v
   WHERE v.club_id = target_club AND v.vote_month = target_month AND v.choice IN ('would_play', 'neutral', 'would_not_play')
  ), done AS (
   SELECT p.game_id, p.user_id, p.finished_at
   FROM game_progress p
   JOIN club_memberships m ON m.club_id = target_club AND m.status = 'active' AND m.user_id = p.user_id
   WHERE p.status = 'finished' AND p.game_id IN (SELECT tally.game_id FROM tally)
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL OR NOT (pr.id = ANY (readable)) THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
     ELSE jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END AS card
   FROM (SELECT cv.user_id AS id FROM cv UNION SELECT done.user_id FROM done) u
   LEFT JOIN profiles pr ON pr.id = u.id
  ), voters AS (
   SELECT cv.game_id,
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
    'added_at', t.added_at,
    'would_play', coalesce(vo.would_play, '[]'::jsonb),
    'neutral', coalesce(vo.neutral_people, '[]'::jsonb),
    'would_not_play', coalesce(vo.would_not_play, '[]'::jsonb),
    'would_play_count', t.yes,
    'neutral_count', t.neutral,
    'would_not_play_count', t.no,
    'points', t.yes - t.no,
    'completed_by', coalesce(c.people, '[]'::jsonb),
    'completed_count', coalesce(c.n, 0),
    'completed_by_me', coalesce(c.by_me, false),
    'my_choice', vo.mine->>'choice',
    'my_reason', vo.mine->>'reason',
    'my_reason_text', vo.mine->>'reason_text',
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = g.id)
   ) ORDER BY t.yes - t.no DESC, t.yes DESC, t.no, g.title), '[]'::jsonb))
  INTO result
  FROM tally t
  JOIN games g ON g.id = t.game_id
  LEFT JOIN voters vo ON vo.game_id = t.game_id
  LEFT JOIN completions c ON c.game_id = t.game_id;
 ELSE
  WITH snaps AS (
   SELECT s.* FROM ranking_snapshots s WHERE s.club_id = target_club AND s.voting_month = voting_key
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL OR NOT (pr.id = ANY (readable)) THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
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
REVOKE ALL ON FUNCTION public.club_ranking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_ranking(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.process_vote_notifications() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 r record;
 scan_key text;
 leader_key text;
 last_scan timestamptz;
 stored_found boolean;
 stored uuid;
 leader uuid;
 leader_title text;
 bucket text := floor(extract(epoch FROM now()) / 300)::bigint::text;
 claimed uuid[];
 leaders integer := 0;
 thresholds integer := 0;
 closed integer := 0;
BEGIN
 PERFORM private.refresh_vote_metrics();

 UPDATE vote_threshold_notification_states s
 SET notification_open = false, opened_at = NULL, updated_at = now()
 WHERE s.notification_open
   AND EXISTS (SELECT 1 FROM votes v
     WHERE v.club_id = s.club_id AND v.user_id = s.user_id AND v.vote_month = s.vote_month
       AND v.created_at >= coalesce(s.notified_at, '-infinity'::timestamptz));
 GET DIAGNOSTICS closed = ROW_COUNT;

 FOR r IN
  SELECT c.id AS club_id, c.name, c.slug, cc.id AS cycle_id,
   to_char(to_date(cc.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM') AS vote_month,
   coalesce(st.secret_voting, false) AS secret
  FROM club_cycles cc
  JOIN clubs c ON c.id = cc.club_id AND c.archived_at IS NULL
  LEFT JOIN club_settings st ON st.club_id = c.id
  WHERE cc.status = 'active'
 LOOP
  scan_key := 'vote-scan:' || r.club_id || ':' || r.vote_month;
  SELECT s.updated_at INTO last_scan FROM push_notification_states s WHERE s.state_key = scan_key;
  CONTINUE WHEN last_scan IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM private.club_vote_tallies t
   WHERE t.club_id = r.club_id AND t.vote_month = r.vote_month AND t.updated_at > last_scan);

  IF NOT r.secret THEN
   leader := private.ballot_leader(r.club_id, r.vote_month);
   leader_key := 'ranking-leader:' || r.club_id || ':' || r.vote_month;
   SELECT true, s.value_uuid INTO stored_found, stored FROM push_notification_states s WHERE s.state_key = leader_key FOR UPDATE;
   IF NOT coalesce(stored_found, false) THEN
    INSERT INTO push_notification_states (state_key, value_uuid) VALUES (leader_key, leader) ON CONFLICT (state_key) DO NOTHING;
   ELSIF stored IS DISTINCT FROM leader THEN
    UPDATE push_notification_states SET value_uuid = leader, updated_at = now() WHERE state_key = leader_key;
    IF stored IS NOT NULL AND leader IS NOT NULL THEN
     SELECT g.title INTO leader_title FROM games g WHERE g.id = leader;
     PERFORM notify_users(club_member_ids(r.club_id), r.club_id, 'ranking_leader', NULL,
      jsonb_build_object('cycle_id', r.cycle_id, 'vote_month', r.vote_month, 'game_id', leader, 'game_title', leader_title,
        'club_name', r.name, 'club_slug', r.slug),
      '/c/' || r.slug || '/ranking',
      'Liderança alterada · ' || r.name,
      coalesce(leader_title, 'Um jogo') || ' tomou a liderança no ranking!',
      'ranking-leader:' || r.vote_month || ':' || leader || ':' || bucket);
     leaders := leaders + 1;
    END IF;
   END IF;
   stored_found := NULL;
  END IF;

  IF last_scan IS NOT NULL AND EXISTS (
   SELECT 1 FROM private.club_vote_tallies t
   WHERE t.club_id = r.club_id AND t.vote_month = r.vote_month AND t.added_at > last_scan) THEN
   WITH ballot AS (
    SELECT t.game_id FROM private.club_vote_tallies t
    WHERE t.club_id = r.club_id AND t.vote_month = r.vote_month AND t.would_play + t.neutral + t.would_not_play > 0
   ), eligible AS (
    SELECT m.user_id FROM club_memberships m
    WHERE m.club_id = r.club_id AND m.status = 'active'
      AND (SELECT count(*) FROM ballot b WHERE NOT EXISTS (
        SELECT 1 FROM votes v
        WHERE v.club_id = r.club_id AND v.vote_month = r.vote_month AND v.game_id = b.game_id AND v.user_id = m.user_id)) >= 3
   ), marked AS (
    INSERT INTO vote_threshold_notification_states AS state
     (club_id, user_id, vote_month, notification_open, notification_sequence, notified_at, opened_at, updated_at)
    SELECT r.club_id, e.user_id, r.vote_month, true, 1, now(), NULL, now() FROM eligible e
    ON CONFLICT (club_id, user_id, vote_month) DO UPDATE
     SET notification_open = true, notification_sequence = state.notification_sequence + 1,
         notified_at = now(), opened_at = NULL, updated_at = now()
     WHERE state.notification_open = false
    RETURNING state.user_id
   )
   SELECT array_agg(marked.user_id) INTO claimed FROM marked;
   IF claimed IS NOT NULL THEN
    PERFORM notify_users(claimed, r.club_id, 'vote_threshold', NULL,
     jsonb_build_object('cycle_id', r.cycle_id, 'vote_month', r.vote_month, 'club_name', r.name, 'club_slug', r.slug),
     '/c/' || r.slug || '/ranking',
     'Novos jogos entraram na votação · ' || r.name,
     'Dê sua opinião.',
     'vote-threshold:' || r.vote_month || ':' || bucket);
    thresholds := thresholds + cardinality(claimed);
   END IF;
   claimed := NULL;
  END IF;

  INSERT INTO push_notification_states (state_key, value_uuid, updated_at)
  VALUES (scan_key, NULL, now() - interval '1 minute')
  ON CONFLICT (state_key) DO UPDATE SET updated_at = excluded.updated_at;
 END LOOP;

 RETURN jsonb_build_object('leaders', leaders, 'thresholds', thresholds, 'closed', closed);
END $$;
REVOKE ALL ON FUNCTION public.process_vote_notifications() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_vote_notifications() TO service_role;

COMMIT;

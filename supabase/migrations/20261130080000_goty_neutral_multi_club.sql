-- Fits master's two production migrations into the multi-club schema:
--   20261123180000_goty_2026_experience (GOTY 2026: Bolão, Seu GOTY, community wall)
--   20261123200000_neutral_vote_choice  ("Neutro" stored as votes.choice = 'neutral')
-- Production ran both before any 20261124* migration of this branch, so this runs on top of them.
-- Additive and idempotent: no vote, pick or snapshot row is rewritten or removed.
--
-- GOTY belongs to a club (product decision of 24/11/2026, docs/goty.md). Today GOTY was open to
-- every signed-in account, which in production meant every member of the one community. With
-- clubs, the community is the legacy club 00000000-0000-4000-8000-000000000001 (every profile
-- becomes its member in 20261124010000), so:
--   * goty_events.club_id (NOT NULL, FK clubs): the 2026 edition belongs to the legacy club.
--   * Every GOTY table is readable and writable only by active members of the edition's club
--     (club_role, which also requires an assured session); people outside it see nothing, not
--     even who took part. The legacy write rules stay (own rows, Bolão window, Seu GOTY open).
--   * Event settings and official winners: platform admins (is_admin, as before) or the club's
--     owner/admins. Nominee covers: any member (fills empty columns only, as before).
--   * GOTY references only catalog games: a club's custom game is never a nominee or a pick.
--   * Explicit grants, PUBLIC/anon revoked on the GOTY functions, and the session_assurance
--     restrictive policy, so the result does not depend on the order the files ran in (a local
--     database that already had every 20261124* file and then received master's files converges
--     to the same state).
--
-- Neutral votes with clubs:
--   * club_ranking returns the neutral participants and count (live and snapshot) and reports a
--     neutral my_choice. Points stay would_play - would_not_play.
--   * freeze_scoped_cycle fills ranking_snapshots.neutral_count / neutral_user_ids and computes
--     legacy_total_points without neutral rows (matching rankingScore('legacy') and master's
--     freeze_cycle_ranking). vote_count and voter_ids keep every answer: neutral is participation.
BEGIN;

-- ------------------------------------------------------------------ GOTY: the edition's club
ALTER TABLE public.goty_events ADD COLUMN IF NOT EXISTS club_id uuid REFERENCES public.clubs(id);
UPDATE public.goty_events SET club_id = '00000000-0000-4000-8000-000000000001' WHERE club_id IS NULL;
ALTER TABLE public.goty_events ALTER COLUMN club_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS goty_events_club_idx ON public.goty_events (club_id);

-- The caller's role in the club that owns an edition (NULL: not an active member).
CREATE OR REPLACE FUNCTION public.goty_edition_role(target_edition integer) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT public.club_role(e.club_id) FROM public.goty_events e WHERE e.edition_year = target_edition;
$$;

-- ------------------------------------------------------------------ GOTY: reads
DROP POLICY IF EXISTS "Leitura de eventos GOTY para autenticados" ON public.goty_events;
CREATE POLICY "Leitura de eventos GOTY para autenticados" ON public.goty_events
  FOR SELECT TO authenticated USING (public.club_role(club_id) IS NOT NULL);

DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
   ('goty_categories', 'Leitura de categorias GOTY para autenticados'),
   ('goty_nominees', 'Leitura de indicados GOTY para autenticados'),
   ('goty_bolao_submissions', 'Leitura de submissoes do bolao para autenticados'),
   ('goty_bolao_votes', 'Leitura de votos do bolao para autenticados'),
   ('goty_personal_categories', 'Leitura de categorias pessoais GOTY para autenticados'),
   ('goty_personal_picks', 'Leitura de escolhas pessoais GOTY para autenticados')
 ) AS t(tbl, policy) LOOP
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policy, r.tbl);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated '
                 'USING (public.goty_edition_role(edition_year) IS NOT NULL)', r.policy, r.tbl);
 END LOOP;
END $$;

-- ------------------------------------------------------------------ GOTY: member writes
DROP POLICY IF EXISTS "Inserir proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes;
CREATE POLICY "Inserir proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  );
DROP POLICY IF EXISTS "Atualizar proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes;
CREATE POLICY "Atualizar proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes
  FOR UPDATE TO authenticated USING (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  ) WITH CHECK (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  );
DROP POLICY IF EXISTS "Remover proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes;
CREATE POLICY "Remover proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes
  FOR DELETE TO authenticated USING (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  );

DROP POLICY IF EXISTS "Inserir propria submissao do bolao enquanto aberto" ON public.goty_bolao_submissions;
CREATE POLICY "Inserir propria submissao do bolao enquanto aberto" ON public.goty_bolao_submissions
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  );
DROP POLICY IF EXISTS "Atualizar propria submissao do bolao enquanto aberto" ON public.goty_bolao_submissions;
CREATE POLICY "Atualizar propria submissao do bolao enquanto aberto" ON public.goty_bolao_submissions
  FOR UPDATE TO authenticated USING (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  ) WITH CHECK (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_bolao_open(edition_year)
  );

DROP POLICY IF EXISTS "Inserir propria escolha pessoal GOTY" ON public.goty_personal_picks;
CREATE POLICY "Inserir propria escolha pessoal GOTY" ON public.goty_personal_picks
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_personal_open(edition_year)
  );
DROP POLICY IF EXISTS "Atualizar propria escolha pessoal GOTY" ON public.goty_personal_picks;
CREATE POLICY "Atualizar propria escolha pessoal GOTY" ON public.goty_personal_picks
  FOR UPDATE TO authenticated USING (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_personal_open(edition_year)
  ) WITH CHECK (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_personal_open(edition_year)
  );
DROP POLICY IF EXISTS "Remover propria escolha pessoal GOTY" ON public.goty_personal_picks;
CREATE POLICY "Remover propria escolha pessoal GOTY" ON public.goty_personal_picks
  FOR DELETE TO authenticated USING (
    auth.uid() = user_id AND public.goty_edition_role(edition_year) IS NOT NULL
    AND public.is_goty_personal_open(edition_year)
  );

-- "Admins gerenciam ..." (is_admin, FOR ALL) stay as master wrote them.

-- ------------------------------------------------------------------ GOTY: administrative RPCs
CREATE OR REPLACE FUNCTION public.goty_can_manage(target_edition integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT public.is_admin(auth.uid()) OR coalesce(public.goty_edition_role(target_edition), '') IN ('owner', 'admin');
$$;

CREATE OR REPLACE FUNCTION public.set_goty_event_settings(
  target_edition_year INTEGER,
  next_status TEXT DEFAULT NULL,
  next_voting_closes_at TIMESTAMPTZ DEFAULT NULL,
  clear_voting_closes_at BOOLEAN DEFAULT FALSE,
  next_personal_voting_open BOOLEAN DEFAULT NULL
)
RETURNS public.goty_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_row public.goty_events;
BEGIN
  IF NOT public.goty_can_manage(target_edition_year) THEN
    RAISE EXCEPTION 'Somente administradores podem alterar as configurações do GOTY.' USING ERRCODE = '42501';
  END IF;

  IF next_status IS NOT NULL AND next_status NOT IN ('open', 'locked', 'results_published') THEN
    RAISE EXCEPTION 'Status de evento GOTY inválido.';
  END IF;

  UPDATE public.goty_events
  SET
    status = COALESCE(next_status, status),
    voting_closes_at = CASE
      WHEN clear_voting_closes_at THEN NULL
      WHEN next_voting_closes_at IS NOT NULL THEN next_voting_closes_at
      ELSE voting_closes_at
    END,
    personal_voting_open = COALESCE(next_personal_voting_open, personal_voting_open),
    updated_at = NOW()
  WHERE edition_year = target_edition_year
  RETURNING * INTO updated_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Edição GOTY % não encontrada.', target_edition_year;
  END IF;

  RETURN updated_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_goty_category_winner(
  target_category_id TEXT,
  target_winner_nominee_id TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.goty_can_manage((SELECT c.edition_year FROM public.goty_categories c WHERE c.id = target_category_id)) THEN
    RAISE EXCEPTION 'Somente administradores podem registrar vencedores oficiais.' USING ERRCODE = '42501';
  END IF;

  IF target_winner_nominee_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.goty_nominees n
    WHERE n.id = target_winner_nominee_id
      AND n.category_id = target_category_id
  ) THEN
    RAISE EXCEPTION 'O vencedor informado não pertence a esta categoria.';
  END IF;

  UPDATE public.goty_categories
  SET
    winner_nominee_id = target_winner_nominee_id,
    winner_set_at = CASE WHEN target_winner_nominee_id IS NULL THEN NULL ELSE NOW() END,
    winner_set_by = CASE WHEN target_winner_nominee_id IS NULL THEN NULL ELSE auth.uid() END
  WHERE id = target_category_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoria GOTY não encontrada.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_goty_nominee_cover(
  target_nominee_id TEXT,
  next_image_url TEXT,
  next_igdb_id INTEGER DEFAULT NULL,
  next_game_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.goty_edition_role(
    (SELECT n.edition_year FROM public.goty_nominees n WHERE n.id = target_nominee_id)
  ) IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.goty_nominees
  SET
    image_url = COALESCE(image_url, next_image_url),
    igdb_id = COALESCE(igdb_id, next_igdb_id),
    game_id = COALESCE(game_id, next_game_id)
  WHERE id = target_nominee_id;
END;
$$;

-- ------------------------------------------------------------------ GOTY: catalog games only
-- A club's custom game (20261130050000) stays inside its club; GOTY is read by another audience.
CREATE OR REPLACE FUNCTION public.guard_goty_catalog_game() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.game_id IS NOT NULL AND EXISTS (SELECT 1 FROM games g WHERE g.id = NEW.game_id AND g.custom_club_id IS NOT NULL) THEN
  RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501', HINT = 'O GOTY usa apenas jogos do catálogo.';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_goty_catalog_game ON public.goty_nominees;
CREATE TRIGGER guard_goty_catalog_game BEFORE INSERT OR UPDATE OF game_id ON public.goty_nominees
  FOR EACH ROW EXECUTE FUNCTION public.guard_goty_catalog_game();
DROP TRIGGER IF EXISTS guard_goty_catalog_game ON public.goty_personal_picks;
CREATE TRIGGER guard_goty_catalog_game BEFORE INSERT OR UPDATE OF game_id ON public.goty_personal_picks
  FOR EACH ROW EXECUTE FUNCTION public.guard_goty_catalog_game();

-- ------------------------------------------------------------------ GOTY: grants and sessions
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['goty_events', 'goty_categories', 'goty_nominees', 'goty_bolao_submissions',
                          'goty_bolao_votes', 'goty_personal_categories', 'goty_personal_picks'] LOOP
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
  -- Writes beyond the member tables pass only the is_admin policies; the app uses the RPCs.
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
  EXECUTE format('DROP POLICY IF EXISTS session_assurance ON public.%I', t);
  EXECUTE format('CREATE POLICY session_assurance ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
                 'USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()))', t);
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.goty_edition_role(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.goty_can_manage(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_goty_bolao_open(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_goty_personal_open(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_goty_event_settings(integer, text, timestamptz, boolean, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_goty_category_winner(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_goty_nominee_cover(text, text, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.goty_edition_role(integer),
  public.goty_can_manage(integer),
  public.is_goty_bolao_open(integer),
  public.is_goty_personal_open(integer),
  public.set_goty_event_settings(integer, text, timestamptz, boolean, boolean),
  public.set_goty_category_winner(text, text),
  public.update_goty_nominee_cover(text, text, integer, uuid)
TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.validate_goty_bolao_vote_nominee() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_goty_catalog_game() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------ Neutral: snapshots
CREATE OR REPLACE FUNCTION public.freeze_scoped_cycle(target_club uuid, cycle_key text, next_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM freeze_scoped_cycle_base(target_club, cycle_key, next_key);
 WITH counts AS (
  SELECT game_id,
   count(*) FILTER (WHERE choice = 'would_play') AS yes,
   count(*) FILTER (WHERE choice = 'neutral') AS neutral,
   count(*) FILTER (WHERE choice = 'would_not_play') AS no,
   coalesce(array_agg(user_id) FILTER (WHERE choice = 'would_play'), '{}'::uuid[]) AS yes_users,
   coalesce(array_agg(user_id) FILTER (WHERE choice = 'neutral'), '{}'::uuid[]) AS neutral_users,
   coalesce(array_agg(user_id) FILTER (WHERE choice = 'would_not_play'), '{}'::uuid[]) AS no_users
  FROM votes WHERE club_id = target_club AND vote_month = next_key GROUP BY game_id
 )
 UPDATE ranking_snapshots s SET
  would_play_count = c.yes,
  neutral_count = c.neutral,
  would_not_play_count = c.no,
  would_play_user_ids = c.yes_users,
  neutral_user_ids = c.neutral_users,
  would_not_play_user_ids = c.no_users,
  -- The legacy formula with neutral left out (base counted every row as a vote).
  legacy_total_points = round(((c.yes + c.no) * 2 * s.playtime_points * s.rating_multiplier
                               / greatest(s.completed_count * 2, 1))::numeric, 1),
  total_points = c.yes - c.no
 FROM counts c WHERE s.club_id = target_club AND s.voting_month = cycle_key AND s.game_id = c.game_id;
 WITH ranked AS (
  SELECT game_id, dense_rank() OVER (ORDER BY total_points DESC)::int AS position
  FROM ranking_snapshots WHERE club_id = target_club AND voting_month = cycle_key
 )
 UPDATE ranking_snapshots s SET position = r.position FROM ranked r
 WHERE s.club_id = target_club AND s.voting_month = cycle_key AND s.game_id = r.game_id;
END $$;
REVOKE ALL ON FUNCTION public.freeze_scoped_cycle(uuid, text, text) FROM PUBLIC, authenticated, anon;

-- ------------------------------------------------------------------ Neutral: club_ranking
-- 20261126090000_club_ranking.sql with neutral answers: a 'neutral' list and count per item,
-- my_choice 'neutral', and neutral people among the snapshot participants. Everything else is
-- unchanged (SECURITY INVOKER, same order, same points).
CREATE OR REPLACE FUNCTION public.club_ranking(target_club uuid, vote_month text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
 me uuid := auth.uid();
 target_month text := club_ranking.vote_month;
 voting_key text;
 result jsonb;
BEGIN
 IF me IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF target_club IS NULL OR target_month IS NULL OR target_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
  RAISE EXCEPTION 'Invalid ranking month' USING ERRCODE = '22023';
 END IF;
 voting_key := to_char(to_date(target_month || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM');

 IF EXISTS (SELECT 1 FROM club_cycles c WHERE c.club_id = target_club AND c.month = voting_key AND c.status = 'active') THEN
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
  SELECT jsonb_build_object('mode', 'live', 'items', coalesce(jsonb_agg(jsonb_build_object(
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
  SELECT jsonb_build_object('mode', 'snapshot', 'items', coalesce(jsonb_agg(jsonb_build_object(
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
END $$;

REVOKE EXECUTE ON FUNCTION public.club_ranking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_ranking(uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

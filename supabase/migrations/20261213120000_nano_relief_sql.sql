BEGIN;

CREATE OR REPLACE FUNCTION public.my_pending_votes() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL THEN
  RETURN '[]'::jsonb;
 END IF;
 RETURN (WITH club AS (
  SELECT c.id, c.name, c.slug,
   to_char(to_date(cc.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM') AS vote_month
  FROM clubs c
  JOIN club_cycles cc ON cc.club_id = c.id AND cc.status = 'active'
  WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
 ), voting AS (
  SELECT club.*, private.club_vote_state(club.id, club.vote_month) AS privacy FROM club
 ), ballot AS (
  SELECT vc.id AS club_id, b.game_id
  FROM voting vc CROSS JOIN LATERAL private.secret_ballot_games(vc.id, vc.vote_month) b
  WHERE vc.privacy = 'hidden'
  UNION
  SELECT vc.id, v.game_id
  FROM voting vc
  JOIN votes v ON v.club_id = vc.id AND v.vote_month = vc.vote_month AND v.choice IN ('would_play', 'neutral', 'would_not_play')
  WHERE vc.privacy = 'open'
 ), mine AS (
  SELECT v.club_id, v.game_id
  FROM voting vc
  JOIN votes v ON v.club_id = vc.id AND v.vote_month = vc.vote_month AND v.user_id = (SELECT auth.uid())
   AND v.choice IN ('would_play', 'neutral', 'would_not_play')
 ), tally AS (
  SELECT b.club_id, count(*) AS total, count(*) FILTER (WHERE mine.game_id IS NULL) AS pending
  FROM ballot b
  JOIN games g ON g.id = b.game_id
  LEFT JOIN mine ON mine.club_id = b.club_id AND mine.game_id = b.game_id
  GROUP BY b.club_id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'club_id', vc.id, 'club_name', vc.name, 'club_slug', vc.slug,
   'vote_month', vc.vote_month, 'pending', t.pending, 'total', t.total) ORDER BY vc.name, vc.id), '[]'::jsonb)
 FROM voting vc
 JOIN tally t ON t.club_id = vc.id
 WHERE t.pending > 0);
END;
$$;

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
  WITH month_votes AS (
    SELECT v.user_id, v.game_id FROM public.votes AS v
    WHERE v.club_id = target_club_id AND v.vote_month = target_vote_month
  ), pool AS (
    SELECT count(DISTINCT month_votes.game_id) AS games FROM month_votes
  ), voted AS (
    SELECT month_votes.user_id, count(DISTINCT month_votes.game_id) AS games FROM month_votes GROUP BY month_votes.user_id
  ), eligible AS (
    SELECT member.user_id
    FROM public.club_memberships AS member
    CROSS JOIN pool
    LEFT JOIN voted ON voted.user_id = member.user_id
    WHERE member.club_id = target_club_id
      AND member.status = 'active'
      AND member.user_id <> source_user_id
      AND pool.games - coalesce(voted.games, 0) >= 3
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

CREATE TABLE IF NOT EXISTS public.product_daily_metric_shards(
 day date NOT NULL,
 event text NOT NULL CHECK(event IN ('account_created','club_created','member_joined','vote_cast','purchase_paid')),
 shard smallint NOT NULL CHECK(shard BETWEEN 0 AND 7),
 count bigint NOT NULL DEFAULT 0 CHECK(count>=0),
 PRIMARY KEY(day,event,shard)
);
ALTER TABLE public.product_daily_metric_shards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_daily_metric_shards FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.product_daily_metric_shards TO service_role;

CREATE OR REPLACE FUNCTION public.count_product_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE metric text=TG_ARGV[0];
BEGIN
 IF TG_TABLE_NAME='club_memberships' THEN
  IF NEW.status<>'active' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.status='active' THEN RETURN NEW; END IF;
 END IF;
 IF TG_TABLE_NAME='checkout_orders' THEN
  IF NEW.status<>'paid' OR OLD.status='paid' THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO product_daily_metric_shards(day,event,shard,count) VALUES((now() AT TIME ZONE 'UTC')::date,metric,floor(random()*8)::smallint,1)
 ON CONFLICT(day,event,shard) DO UPDATE SET count=product_daily_metric_shards.count+1;
 RETURN NEW;
END $$;

-- ci: destructive-approved ALTER PUBLICATION supabase_realtime DROP TABLE only stops change streaming for club_meeting_options, club_meeting_option_votes and club_meeting_rsvps, which no client subscribes to; no table, row or column is dropped.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'club_meeting_options') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.club_meeting_options;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'club_meeting_option_votes') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.club_meeting_option_votes;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'club_meeting_rsvps') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.club_meeting_rsvps;
  END IF;
END $$;

ALTER POLICY deletion_own_read ON public.account_deletion_requests USING (user_id = (SELECT auth.uid()));
ALTER POLICY deletion_own_request ON public.account_deletion_requests WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY preferences_own ON public.account_preferences USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY "Permitir exclusão de backlog próprio" ON public.backlogs USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Permitir inserção de backlog próprio" ON public.backlogs WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Meses visiveis para autenticados" ON public.club_months USING ((SELECT auth.role()) = 'authenticated'::text);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'completed_games' AND policyname = 'Permitir exclusao de jogo finalizado proprio') THEN
    ALTER POLICY "Permitir exclusao de jogo finalizado proprio" ON public.completed_games USING ((SELECT auth.uid()) = user_id);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'completed_games' AND policyname = 'Permitir insercao de jogo finalizado proprio') THEN
    ALTER POLICY "Permitir insercao de jogo finalizado proprio" ON public.completed_games WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END $$;
ALTER POLICY "Permitir exclusao de jogo zerado proprio" ON public.completed_games USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Permitir insercao de jogo zerado proprio" ON public.completed_games WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY notes_private ON public.cycle_note_snapshots USING (user_id = (SELECT auth.uid()));
ALTER POLICY "Criar favorito proprio" ON public.favorite_games WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Excluir favorito proprio" ON public.favorite_games USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Atualizar anotacoes proprias" ON public.game_notes USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Criar anotacoes proprias" ON public.game_notes WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Excluir anotacoes proprias" ON public.game_notes USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Ler anotacoes proprias" ON public.game_notes USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Atualizar progresso proprio" ON public.game_progress USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Criar progresso proprio" ON public.game_progress WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Excluir progresso proprio" ON public.game_progress USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Permitir leitura de jogos para usuários autenticados" ON public.games USING ((SELECT auth.role()) = 'authenticated'::text);
ALTER POLICY "Users read own native push installations" ON public.native_push_installations USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Permitir atualização do próprio perfil" ON public.profiles USING ((SELECT auth.uid()) = id);
ALTER POLICY "Usuarios atualizam as proprias assinaturas push" ON public.push_subscriptions USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios criam as proprias assinaturas push" ON public.push_subscriptions WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios removem as proprias assinaturas push" ON public.push_subscriptions USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios veem as proprias assinaturas push" ON public.push_subscriptions USING ((SELECT auth.uid()) = user_id);
ALTER POLICY blocks_own ON public.user_blocks USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY "Usuários adicionam os próprios consoles" ON public.user_platforms WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuários removem os próprios consoles" ON public.user_platforms USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Concessoes proprias visiveis ao usuario" ON public.user_reward_grants USING ((SELECT auth.uid()) = user_id);

COMMIT;

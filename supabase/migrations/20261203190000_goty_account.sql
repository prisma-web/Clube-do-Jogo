BEGIN;

ALTER TABLE public.goty_events ALTER COLUMN club_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION private.goty_circle_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT x.id), '{}'::uuid[]) FROM (
  SELECT m.user_id AS id FROM club_memberships m WHERE m.club_id = ANY (my_club_ids()) AND m.status = 'active'
  UNION ALL
  SELECT unnest(my_followee_ids())) x
 WHERE NOT (x.id = ANY (private.blocked_pair_ids()));
$$;
REVOKE ALL ON FUNCTION private.goty_circle_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.goty_circle_ids() TO authenticated, service_role;

ALTER POLICY "Leitura de eventos GOTY para autenticados" ON public.goty_events USING (true);
ALTER POLICY "Leitura de categorias GOTY para autenticados" ON public.goty_categories USING (true);
ALTER POLICY "Leitura de indicados GOTY para autenticados" ON public.goty_nominees USING (true);
ALTER POLICY "Leitura de categorias pessoais GOTY para autenticados" ON public.goty_personal_categories USING (true);

ALTER POLICY "Leitura de submissoes do bolao para autenticados" ON public.goty_bolao_submissions
  USING (user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT private.goty_circle_ids())::uuid[]));
ALTER POLICY "Leitura de votos do bolao para autenticados" ON public.goty_bolao_votes
  USING (user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT private.goty_circle_ids())::uuid[]));
ALTER POLICY "Leitura de escolhas pessoais GOTY para autenticados" ON public.goty_personal_picks
  USING (user_id = (SELECT auth.uid()) OR user_id = ANY ((SELECT private.goty_circle_ids())::uuid[]));

ALTER POLICY "Inserir proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year));
ALTER POLICY "Atualizar proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes
  USING (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year))
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year));
ALTER POLICY "Remover proprio voto do bolao enquanto aberto" ON public.goty_bolao_votes
  USING (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year));
ALTER POLICY "Inserir propria submissao do bolao enquanto aberto" ON public.goty_bolao_submissions
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year));
ALTER POLICY "Atualizar propria submissao do bolao enquanto aberto" ON public.goty_bolao_submissions
  USING (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year))
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_goty_bolao_open(edition_year));
ALTER POLICY "Inserir propria escolha pessoal GOTY" ON public.goty_personal_picks
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_goty_personal_open(edition_year));
ALTER POLICY "Atualizar propria escolha pessoal GOTY" ON public.goty_personal_picks
  USING (user_id = (SELECT auth.uid()) AND public.is_goty_personal_open(edition_year))
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_goty_personal_open(edition_year));
ALTER POLICY "Remover propria escolha pessoal GOTY" ON public.goty_personal_picks
  USING (user_id = (SELECT auth.uid()) AND public.is_goty_personal_open(edition_year));

CREATE OR REPLACE FUNCTION public.goty_can_manage(target_edition integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT session_assured() AND is_admin(auth.uid()) AND EXISTS (SELECT 1 FROM goty_events e WHERE e.edition_year = target_edition);
$$;

CREATE OR REPLACE FUNCTION public.profile_goty(target_user uuid, target_edition integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF NOT can_view_profile(target_user) OR target_user = ANY (private.blocked_pair_ids()) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object(
  'profile', (SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop)
              FROM profiles p WHERE p.id = target_user),
  'votes', (SELECT coalesce(jsonb_agg(to_jsonb(v)), '[]'::jsonb) FROM goty_bolao_votes v
            WHERE v.user_id = target_user AND v.edition_year = target_edition),
  'submission', (SELECT to_jsonb(s) FROM goty_bolao_submissions s WHERE s.user_id = target_user AND s.edition_year = target_edition),
  'picks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM goty_personal_picks k
            WHERE k.user_id = target_user AND k.edition_year = target_edition));
END $$;
REVOKE ALL ON FUNCTION public.profile_goty(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_goty(uuid, integer) TO authenticated, service_role;

DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'goty_events') THEN
   ALTER PUBLICATION supabase_realtime ADD TABLE public.goty_events;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'goty_categories') THEN
   ALTER PUBLICATION supabase_realtime ADD TABLE public.goty_categories;
  END IF;
 END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Phase 4: the club cards also carry the active cycle's start, so the card can name the cycle by its
-- length ("Jogo de novembro", "Jogo da semana", "Jogo da vez"); so do the game page's club relations.
-- Additive: same functions and grants, two more keys.
BEGIN;
CREATE OR REPLACE FUNCTION public.my_club_cards() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH mine AS (
   SELECT c.id FROM clubs c WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
 ), members AS (
   SELECT m.club_id, m.user_id, m.joined_at FROM club_memberships m JOIN mine ON mine.id = m.club_id
   WHERE m.status = 'active'
 ), cycles AS (
   SELECT cc.club_id, cc.month, cc.started_at, cc.ends_at, g.id AS game_id, g.title, g.image_url
   FROM club_cycles cc JOIN mine ON mine.id = cc.club_id LEFT JOIN games g ON g.id = cc.game_id
   WHERE cc.status = 'active'
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'club_id', mine.id,
   'members', (SELECT count(*) FROM members x WHERE x.club_id = mine.id),
   'people', (
     SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop)
                               ORDER BY (p.id = (SELECT auth.uid())), x.joined_at), '[]'::jsonb)
     FROM (SELECT * FROM members x WHERE x.club_id = mine.id ORDER BY (x.user_id = (SELECT auth.uid())), x.joined_at LIMIT 5) x
     JOIN profiles p ON p.id = x.user_id),
   'cycle', (
     SELECT jsonb_build_object('month', cy.month, 'started_at', cy.started_at, 'ends_at', cy.ends_at, 'game',
              CASE WHEN cy.game_id IS NULL THEN NULL
                   ELSE jsonb_build_object('id', cy.game_id, 'title', cy.title, 'image_url', cy.image_url) END)
     FROM cycles cy WHERE cy.club_id = mine.id),
   'playing', (
     SELECT count(*) FROM cycles cy JOIN members x ON x.club_id = cy.club_id
     JOIN game_progress gp ON gp.user_id = x.user_id AND gp.game_id = cy.game_id
     WHERE cy.club_id = mine.id AND gp.status = 'started'),
   'finished', (
     SELECT count(*) FROM cycles cy JOIN members x ON x.club_id = cy.club_id
     JOIN game_progress gp ON gp.user_id = x.user_id AND gp.game_id = cy.game_id
     WHERE cy.club_id = mine.id AND gp.status = 'finished')
 )), '[]'::jsonb)
 FROM mine;
$$;

REVOKE ALL ON FUNCTION public.keep_club_picture_stamp() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_club_picture(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_picture(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.my_club_cards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_club_cards() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.game_club_relations(target_game uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH mine AS (
   SELECT c.id, c.name, c.slug FROM clubs c WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
 ), relations AS (
   SELECT CASE cc.status WHEN 'active' THEN 'current' ELSE 'past' END AS kind,
          mine.id AS club_id, mine.name, mine.slug, cc.month, cc.started_at, cc.ends_at, NULL::integer AS would_play
   FROM club_cycles cc JOIN mine ON mine.id = cc.club_id
   WHERE cc.game_id = target_game
   UNION ALL
   SELECT 'voting', mine.id, mine.name, mine.slug, cc.month, cc.started_at, cc.ends_at,
          (count(*) FILTER (WHERE v.choice = 'would_play'))::integer
   FROM club_cycles cc JOIN mine ON mine.id = cc.club_id
   JOIN votes v ON v.club_id = cc.club_id AND v.game_id = target_game
    AND v.vote_month = to_char(to_date(cc.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM')
   WHERE cc.status = 'active' AND cc.game_id IS DISTINCT FROM target_game
   GROUP BY mine.id, mine.name, mine.slug, cc.month, cc.started_at, cc.ends_at
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'kind', kind, 'club_id', club_id, 'club_name', name, 'club_slug', slug, 'month', month, 'started_at', started_at, 'ends_at', ends_at, 'would_play', would_play)
   ORDER BY CASE kind WHEN 'current' THEN 0 WHEN 'voting' THEN 1 ELSE 2 END, month DESC, name), '[]'::jsonb)
 FROM relations;
$$;

COMMIT;

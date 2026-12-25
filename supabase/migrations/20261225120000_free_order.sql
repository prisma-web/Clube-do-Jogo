BEGIN;

CREATE TABLE IF NOT EXISTS public.shelf_sorts (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 shelf text NOT NULL,
 sort text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, shelf),
 CONSTRAINT shelf_sorts_shelf_check CHECK (shelf IN ('all', 'favorites', 'want', 'playing', 'paused', 'finished', 'completed', 'abandoned')),
 CONSTRAINT shelf_sorts_sort_check CHECK (sort ~ '^[a-z_]{1,24}$')
);

CREATE TABLE IF NOT EXISTS public.list_sorts (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 list_id uuid NOT NULL REFERENCES public.game_lists(id) ON DELETE CASCADE,
 sort text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, list_id),
 CONSTRAINT list_sorts_sort_check CHECK (sort ~ '^[a-z_]{1,24}$')
);
CREATE INDEX IF NOT EXISTS list_sorts_list ON public.list_sorts (list_id);

CREATE TABLE IF NOT EXISTS public.shelf_positions (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 shelf text NOT NULL,
 game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
 position double precision NOT NULL,
 placed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, shelf, game_id),
 CONSTRAINT shelf_positions_shelf_check CHECK (shelf IN ('want', 'playing', 'paused', 'finished', 'completed', 'abandoned')),
 CONSTRAINT shelf_positions_position_range CHECK (position BETWEEN -1e12 AND 1e12)
);
CREATE INDEX IF NOT EXISTS shelf_positions_game ON public.shelf_positions (game_id);

ALTER TABLE public.shelf_sorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.list_sorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shelf_positions ENABLE ROW LEVEL SECURITY;

CREATE POLICY session_assurance ON public.shelf_sorts AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));
CREATE POLICY session_assurance ON public.list_sorts AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));
CREATE POLICY session_assurance ON public.shelf_positions AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));

CREATE POLICY shelf_sorts_own ON public.shelf_sorts FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY list_sorts_own ON public.list_sorts FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY shelf_positions_own ON public.shelf_positions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.shelf_sorts, public.list_sorts, public.shelf_positions FROM anon, authenticated;
GRANT SELECT ON public.shelf_sorts, public.list_sorts, public.shelf_positions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shelf_sorts, public.list_sorts, public.shelf_positions TO service_role;

CREATE OR REPLACE FUNCTION public.set_shelf_sort(target_shelf text, chosen text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 INSERT INTO shelf_sorts AS s (user_id, shelf, sort) VALUES (me, target_shelf, chosen)
 ON CONFLICT (user_id, shelf) DO UPDATE SET sort = EXCLUDED.sort, updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.set_list_sort(target_list uuid, chosen text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 PERFORM 1 FROM game_lists l WHERE l.id = target_list AND l.owner_id = me;
 IF NOT FOUND THEN RAISE EXCEPTION 'Action not permitted' USING ERRCODE = '42501'; END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 INSERT INTO list_sorts AS s (user_id, list_id, sort) VALUES (me, target_list, chosen)
 ON CONFLICT (user_id, list_id) DO UPDATE SET sort = EXCLUDED.sort, updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.place_shelf_games(target_shelf text, game_ids uuid[], positions double precision[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF target_shelf IS NULL OR target_shelf NOT IN ('want', 'playing', 'paused', 'finished', 'completed', 'abandoned')
    OR game_ids IS NULL OR positions IS NULL
    OR cardinality(game_ids) <> cardinality(positions) OR cardinality(game_ids) > 2000
    OR cardinality(game_ids) <> (SELECT count(DISTINCT g) FROM unnest(game_ids) g) THEN
  RAISE EXCEPTION 'shelf_order_invalid' USING ERRCODE = 'P0001', HINT = 'Não foi possível salvar a ordem. Tente de novo.';
 END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(concat('shelf_order:', me, ':', target_shelf), 0));
 INSERT INTO shelf_positions AS p (user_id, shelf, game_id, position)
 SELECT me, target_shelf, t.g, t.p FROM unnest(game_ids, positions) AS t(g, p)
 WHERE EXISTS (SELECT 1 FROM game_statuses s WHERE s.user_id = me AND s.game_id = t.g AND s.status = target_shelf)
 ON CONFLICT (user_id, shelf, game_id) DO UPDATE SET position = EXCLUDED.position, placed_at = now();
 DELETE FROM shelf_positions p
 WHERE p.user_id = me AND p.shelf = target_shelf
   AND NOT EXISTS (SELECT 1 FROM game_statuses s WHERE s.user_id = me AND s.game_id = p.game_id AND s.status = target_shelf);
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', p.game_id, 'position', p.position, 'placed_at', p.placed_at) ORDER BY p.position), '[]'::jsonb)
         FROM shelf_positions p WHERE p.user_id = me AND p.shelf = target_shelf);
END $$;

CREATE OR REPLACE FUNCTION public.place_game_list_item() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total integer; last integer; ranked_list boolean;
BEGIN
 IF TG_OP = 'INSERT' THEN
  SELECT l.ranked INTO ranked_list FROM game_lists l WHERE l.id = NEW.list_id FOR UPDATE;
  SELECT count(*), coalesce(max(i.position), 0) INTO total, last FROM game_list_items i WHERE i.list_id = NEW.list_id;
  IF total >= 500 THEN
   RAISE EXCEPTION 'list_item_limit_reached' USING ERRCODE = 'P0001', HINT = 'Uma lista aceita até 500 jogos.';
  END IF;
  IF NEW.position IS NULL AND ranked_list IS FALSE AND total > 0 THEN
   PERFORM set_config('clube.list_shift', 'on', true);
   UPDATE game_list_items i SET position = i.position + 1 WHERE i.list_id = NEW.list_id;
   PERFORM set_config('clube.list_shift', '', true);
   NEW.position = 1;
  END IF;
  NEW.position = coalesce(NEW.position, last + 1);
  NEW.note = nullif(btrim(NEW.note), '');
  RETURN NEW;
 END IF;
 IF TG_OP = 'UPDATE' THEN NEW.note = nullif(btrim(NEW.note), ''); RETURN NEW; END IF;
 RETURN OLD;
END $$;

CREATE OR REPLACE FUNCTION public.touch_game_list() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF current_setting('clube.list_shift', true) = 'on' THEN RETURN NULL; END IF;
 UPDATE game_lists l SET updated_at = now() WHERE l.id = coalesce(NEW.list_id, OLD.list_id);
 RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.place_game_list_item(), public.touch_game_list() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_shelf_sort(text, text), public.set_list_sort(uuid, text), public.place_shelf_games(text, uuid[], double precision[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_shelf_sort(text, text), public.set_list_sort(uuid, text), public.place_shelf_games(text, uuid[], double precision[])
 TO authenticated, service_role;

COMMIT;

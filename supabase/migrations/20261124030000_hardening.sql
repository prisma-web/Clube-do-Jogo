-- ci: destructive-approved revokes EXECUTE on the admin cycle functions; the club_rewards UPDATE maps the legacy theme ids and names one to one to the brand-neutral ones (zelda->deluxe, nier->retro-tech, crossing->peaceful-island, ori->luminous-grove) and leaves other rows as they are; no row is deleted
BEGIN;
CREATE TABLE public.catalog_game_links(catalog_id uuid PRIMARY KEY,game_id uuid NOT NULL UNIQUE REFERENCES public.games(id));
ALTER TABLE public.catalog_game_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY catalog_links_read ON public.catalog_game_links FOR SELECT TO authenticated USING(true);
CREATE TABLE public.request_limits(bucket text NOT NULL,actor uuid NOT NULL,window_start timestamptz NOT NULL,hits integer NOT NULL,PRIMARY KEY(bucket,actor));
ALTER TABLE public.request_limits ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.consume_request_limit(bucket_name text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cap integer; count_now integer;
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 cap=CASE bucket_name WHEN 'catalog' THEN 60 WHEN 'invite' THEN 10 WHEN 'checkout' THEN 5 WHEN 'push' THEN 20 ELSE 20 END;
 INSERT INTO request_limits(bucket,actor,window_start,hits) VALUES(bucket_name,auth.uid(),now(),1)
 ON CONFLICT(bucket,actor) DO UPDATE SET
 hits=CASE WHEN request_limits.window_start<now()-interval '1 minute' THEN 1 ELSE request_limits.hits+1 END,
 window_start=CASE WHEN request_limits.window_start<now()-interval '1 minute' THEN now() ELSE request_limits.window_start END
 RETURNING hits INTO count_now;
 RETURN count_now<=cap;
END $$;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
 AND p.proname IN ('set_user_role','set_club_game','undo_club_game_change','redo_club_game_change','get_club_game_undo_preview','freeze_cycle_game_state','freeze_cycle_ranking','finalize_closed_club_months') LOOP
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,authenticated,anon',f.signature);
 END LOOP;
END $$;
DROP POLICY club_read ON public.cycle_note_snapshots;
CREATE POLICY notes_private ON public.cycle_note_snapshots FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE OR REPLACE FUNCTION public.guard_club_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF length(NEW.body)>10000 OR length(trim(NEW.body))=0 THEN RAISE EXCEPTION 'Invalid comment'; END IF;
 IF NOT EXISTS(SELECT 1 FROM club_cycles WHERE club_id=NEW.club_id AND month=NEW.club_month AND game_id=NEW.game_id AND status='active') THEN RAISE EXCEPTION 'Cycle is not active'; END IF;
 IF NEW.parent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM club_comments WHERE id=NEW.parent_id AND club_id=NEW.club_id AND club_month=NEW.club_month AND game_id=NEW.game_id) THEN RAISE EXCEPTION 'Invalid reply'; END IF;
 IF TG_OP='INSERT' AND NOT consume_request_limit('comment') THEN RAISE EXCEPTION 'Too many comments'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_club_comment BEFORE INSERT OR UPDATE ON public.club_comments FOR EACH ROW EXECUTE FUNCTION public.guard_club_comment();
UPDATE public.club_rewards SET theme_id=CASE theme_id WHEN 'zelda' THEN 'deluxe' WHEN 'nier' THEN 'retro-tech' WHEN 'crossing' THEN 'peaceful-island' WHEN 'ori' THEN 'luminous-grove' ELSE theme_id END,
 name=replace(replace(replace(replace(name,'Zelda Deluxe','Deluxe'),'NieR: Automata','Retro Tech'),'Animal Crossing','Ilha Pacífica'),'Floresta de Nibel','Bosque Luminoso');
COMMIT;

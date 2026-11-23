BEGIN;
CREATE FUNCTION public.preserve_cycle_contributions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.game_id IS DISTINCT FROM OLD.game_id AND EXISTS(SELECT 1 FROM club_comments WHERE club_id=OLD.club_id AND club_month=OLD.month) THEN RAISE EXCEPTION 'O ciclo já tem comentários. Inicie um novo ciclo para preservar a conversa.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER preserve_cycle_contributions BEFORE UPDATE ON public.club_cycles FOR EACH ROW EXECUTE FUNCTION public.preserve_cycle_contributions();
COMMIT;

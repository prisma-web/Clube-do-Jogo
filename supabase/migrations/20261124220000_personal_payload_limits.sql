BEGIN;
CREATE FUNCTION public.guard_personal_payload() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='game_notes' THEN
  IF (TG_OP='INSERT' OR NEW.image_data_url IS DISTINCT FROM OLD.image_data_url) AND NEW.image_data_url IS NOT NULL AND (octet_length(NEW.image_data_url)>5500000 OR NEW.image_data_url !~ '^data:image/(png|jpeg|webp|gif);base64,') THEN RAISE EXCEPTION 'Use an image of up to 4 MB in PNG, JPEG, WebP or GIF format'; END IF;
 ELSIF TG_TABLE_NAME='push_subscriptions' THEN
  IF length(NEW.endpoint)>2048 OR length(NEW.p256dh)>256 OR length(NEW.auth)>256 THEN RAISE EXCEPTION 'Invalid push subscription'; END IF;
 END IF;
 IF auth.uid() IS NOT NULL AND NOT consume_request_limit(CASE WHEN TG_TABLE_NAME='game_notes' THEN 'notes' ELSE 'push-record' END) THEN RAISE EXCEPTION 'Too many changes; try again later'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER personal_note_payload BEFORE INSERT OR UPDATE ON public.game_notes FOR EACH ROW EXECUTE FUNCTION public.guard_personal_payload();
CREATE TRIGGER push_payload BEFORE INSERT OR UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.guard_personal_payload();
COMMIT;

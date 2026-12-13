BEGIN;

ALTER TABLE public.game_notes ADD COLUMN IF NOT EXISTS image_key text;
ALTER TABLE public.cycle_note_snapshots ADD COLUMN IF NOT EXISTS image_key text;

ALTER TABLE public.game_notes
  DROP CONSTRAINT IF EXISTS game_notes_image_key_check,
  ADD CONSTRAINT game_notes_image_key_check CHECK (
    image_key IS NULL OR (
      image_key ~ '^notes/[0-9a-f-]{36}/[0-9a-f]{64}\.(webp|jpg|png|gif)$'
      AND starts_with(image_key, 'notes/' || user_id::text || '/')
      AND image_data_url IS NULL
    )
  ) NOT VALID;

ALTER TABLE public.cycle_note_snapshots
  DROP CONSTRAINT IF EXISTS cycle_note_snapshots_image_key_check,
  ADD CONSTRAINT cycle_note_snapshots_image_key_check CHECK (
    image_key IS NULL OR (
      image_key ~ '^notes/[0-9a-f-]{36}/[0-9a-f]{64}\.(webp|jpg|png|gif)$'
      AND starts_with(image_key, 'notes/' || user_id::text || '/')
      AND image_data_url IS NULL
    )
  ) NOT VALID;

ALTER TABLE public.game_notes
  DROP CONSTRAINT IF EXISTS game_notes_check,
  ADD CONSTRAINT game_notes_check CHECK (
    char_length(btrim(body)) > 0 OR image_data_url IS NOT NULL OR image_key IS NOT NULL
  ) NOT VALID;

CREATE OR REPLACE FUNCTION public.guard_personal_payload() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE used bigint;
BEGIN
 IF TG_TABLE_NAME = 'game_notes' THEN
  IF TG_OP = 'UPDATE' AND NEW.image_data_url IS NOT NULL AND NEW.image_data_url IS DISTINCT FROM OLD.image_data_url
     AND NEW.image_key IS NOT DISTINCT FROM OLD.image_key THEN
   NEW.image_key := NULL;
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.image_data_url IS DISTINCT FROM OLD.image_data_url) AND NEW.image_data_url IS NOT NULL THEN
   IF NEW.image_data_url !~ '^data:image/(png|jpeg|webp|gif);base64,' THEN
    RAISE EXCEPTION 'note_image_invalid' USING ERRCODE = 'P0001', HINT = 'Use uma imagem PNG, JPEG, WebP ou GIF.';
   END IF;
   IF octet_length(NEW.image_data_url) > 1500000 THEN
    RAISE EXCEPTION 'note_image_too_large' USING ERRCODE = 'P0001', HINT = 'Use uma imagem de até 1 MB.';
   END IF;
   SELECT coalesce(sum(octet_length(image_data_url)), 0) INTO used
   FROM game_notes WHERE user_id = NEW.user_id AND id <> NEW.id AND image_data_url IS NOT NULL;
   IF used + octet_length(NEW.image_data_url) > 50000000 THEN
    RAISE EXCEPTION 'note_image_quota_exceeded' USING ERRCODE = 'P0001', HINT = 'Suas anotações já usam o limite de 50 MB em imagens.';
   END IF;
  END IF;
 ELSIF TG_TABLE_NAME = 'push_subscriptions' THEN
  IF length(NEW.endpoint) > 2048 OR length(NEW.p256dh) > 256 OR length(NEW.auth) > 256 THEN
   RAISE EXCEPTION 'Invalid push subscription';
  END IF;
 END IF;
 IF auth.uid() IS NOT NULL AND NOT consume_request_limit(CASE WHEN TG_TABLE_NAME = 'game_notes' THEN 'notes' ELSE 'push-record' END) THEN
  RAISE EXCEPTION 'Too many changes; try again later';
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.freeze_scoped_cycle_base(target_club uuid,cycle_key text,next_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE selected uuid;
BEGIN
 SELECT game_id INTO selected FROM club_cycles WHERE club_id=target_club AND month=cycle_key;
 INSERT INTO cycle_progress_snapshots(club_id,cycle_month,game_id,user_id,status,rating,rating_mode,rating_details,started_at,finished_at)
 SELECT target_club,cycle_key,selected,m.user_id,coalesce(p.status,'not_started'),p.rating,p.rating_mode,p.rating_details,p.started_at,p.finished_at
 FROM club_memberships m LEFT JOIN game_progress p ON p.user_id=m.user_id AND p.game_id=selected
 WHERE m.club_id=target_club AND m.status='active' ON CONFLICT DO NOTHING;
 INSERT INTO cycle_note_snapshots(club_id,cycle_month,note_id,user_id,game_id,body,image_data_url,image_key,created_at,updated_at)
 SELECT target_club,cycle_key,n.id,n.user_id,n.game_id,n.body,CASE WHEN n.image_key IS NULL THEN n.image_data_url END,n.image_key,n.created_at,n.updated_at FROM game_notes n JOIN club_memberships m ON m.user_id=n.user_id AND m.club_id=target_club AND m.status='active'
 WHERE n.game_id=selected ON CONFLICT DO NOTHING;
 WITH counts AS (
 SELECT v.game_id,count(*)::int vote_count,array_agg(v.user_id) voter_ids FROM votes v WHERE v.club_id=target_club AND v.vote_month=next_key GROUP BY v.game_id
 ), scored AS (
 SELECT c.*,g.title,coalesce(p.finished,0)::int completed_count,coalesce(p.users,'{}'::uuid[]) completed_user_ids,
 CASE WHEN g.duration_hours<8 THEN 1 WHEN g.duration_hours<=15 THEN 3 WHEN g.duration_hours<=20 THEN 2 ELSE 1 END::numeric playtime_points,
 coalesce(nullif(g.average_rating,0),50)/100.0 rating_multiplier
 FROM counts c JOIN games g ON g.id=c.game_id LEFT JOIN LATERAL (SELECT count(*) finished,array_agg(gp.user_id) users FROM game_progress gp JOIN club_memberships m ON m.user_id=gp.user_id AND m.club_id=target_club AND m.status='active' WHERE gp.game_id=c.game_id AND gp.status='finished') p ON true
 ), totals AS (SELECT *,vote_count*2*playtime_points*rating_multiplier/greatest(completed_count*2,1) total_points FROM scored)
 INSERT INTO ranking_snapshots(club_id,voting_month,target_month,game_id,position,vote_count,completed_count,voter_ids,completed_user_ids,playtime_points,rating_multiplier,total_points)
 SELECT target_club,cycle_key,next_key,game_id,row_number() OVER(ORDER BY total_points DESC,title)::int,vote_count,completed_count,voter_ids,completed_user_ids,playtime_points,rating_multiplier,round(total_points,1) FROM totals ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.freeze_scoped_cycle_base(uuid,text,text) FROM PUBLIC,authenticated,anon;

COMMIT;

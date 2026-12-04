BEGIN;

ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS profile_themes boolean NOT NULL DEFAULT true;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_theme text
  CHECK (profile_theme IS NULL OR profile_theme ~ '^[a-z][a-z0-9-]{0,39}$');

CREATE OR REPLACE FUNCTION public.set_profile_theme(new_theme text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF NOT (SELECT s.profile_themes FROM platform_settings s) THEN
  RAISE EXCEPTION 'profile_themes_off' USING ERRCODE = 'P0001', HINT = 'O tema do perfil está desligado por enquanto.';
 END IF;
 IF new_theme IS NOT NULL
    AND new_theme NOT IN ('original', 'deluxe', 'retro-tech', 'peaceful-island')
    AND NOT EXISTS (SELECT 1 FROM user_reward_grants g JOIN club_rewards r ON r.id = g.reward_id
                    WHERE g.user_id = me AND r.kind = 'theme' AND r.theme_id = new_theme) THEN
  RAISE EXCEPTION 'profile_theme_unavailable' USING ERRCODE = 'P0001', HINT = 'Você ainda não tem este tema.';
 END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 UPDATE profiles SET profile_theme = new_theme WHERE id = me;
END $$;
REVOKE ALL ON FUNCTION public.set_profile_theme(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_theme(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.public_profile(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'created_at', p.created_at,
   'backdrop_game_ids', p.backdrop_game_ids, 'backdrop_tone', p.backdrop_tone,
   'backdrop_framing', p.backdrop_framing, 'backdrop_intensity', p.backdrop_intensity,
   'backdrop_cuts', p.backdrop_cuts, 'favorite_genres', p.favorite_genres,
   'profile_themes', s.profile_themes, 'profile_theme', CASE WHEN s.profile_themes THEN p.profile_theme END)
 FROM profiles p CROSS JOIN platform_settings s WHERE p.id = target_user;
$$;

COMMIT;

BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS favorite_genres text[]
  CHECK (favorite_genres IS NULL OR (cardinality(favorite_genres) <= 8 AND array_position(favorite_genres, NULL) IS NULL
    AND length(array_to_string(favorite_genres, '')) <= 400));

GRANT SELECT (favorite_genres) ON public.profiles TO authenticated;
GRANT UPDATE (favorite_genres) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.public_profile(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'created_at', p.created_at,
   'backdrop_game_ids', p.backdrop_game_ids, 'backdrop_tone', p.backdrop_tone,
   'backdrop_framing', p.backdrop_framing, 'backdrop_intensity', p.backdrop_intensity,
   'favorite_genres', p.favorite_genres)
 FROM profiles p WHERE p.id = target_user;
$$;

COMMIT;

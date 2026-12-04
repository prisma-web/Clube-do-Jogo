BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS backdrop_cuts smallint[]
  CHECK (backdrop_cuts IS NULL OR (cardinality(backdrop_cuts) <= 4 AND array_position(backdrop_cuts, NULL) IS NULL
    AND -200 <= ALL (backdrop_cuts) AND 200 >= ALL (backdrop_cuts)));

GRANT SELECT (backdrop_cuts) ON public.profiles TO authenticated;
GRANT UPDATE (backdrop_cuts) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.public_profile(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'created_at', p.created_at,
   'backdrop_game_ids', p.backdrop_game_ids, 'backdrop_tone', p.backdrop_tone,
   'backdrop_framing', p.backdrop_framing, 'backdrop_intensity', p.backdrop_intensity,
   'backdrop_cuts', p.backdrop_cuts, 'favorite_genres', p.favorite_genres)
 FROM profiles p WHERE p.id = target_user;
$$;

COMMIT;

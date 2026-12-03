BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS backdrop_intensity smallint;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_backdrop_intensity_range;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_backdrop_intensity_range
  CHECK (backdrop_intensity IS NULL OR backdrop_intensity BETWEEN 0 AND 100);

GRANT SELECT(backdrop_intensity) ON public.profiles TO authenticated;
GRANT UPDATE(backdrop_intensity) ON public.profiles TO authenticated;

COMMIT;

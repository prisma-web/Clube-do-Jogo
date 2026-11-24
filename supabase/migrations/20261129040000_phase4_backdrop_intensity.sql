-- Phase 4: how strongly the profile backdrop is tinted with its tone, chosen by the person.
--
-- profiles.backdrop_intensity  0 (no tint: the covers stay in gray) to 100 (fully tinted); null keeps
--                              the app's default. Readable and writable like the other backdrop_*
--                              columns (20261129030000_phase4_profile_showcase.sql).
--
-- Additive and idempotent: no data is rewritten.
BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS backdrop_intensity smallint;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_backdrop_intensity_range;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_backdrop_intensity_range
  CHECK (backdrop_intensity IS NULL OR backdrop_intensity BETWEEN 0 AND 100);

GRANT SELECT(backdrop_intensity) ON public.profiles TO authenticated;
GRANT UPDATE(backdrop_intensity) ON public.profiles TO authenticated;

COMMIT;

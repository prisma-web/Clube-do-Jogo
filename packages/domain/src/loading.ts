export const LOADER_DELAY_MS = 400;
export const LOADER_MIN_MS = 500;
export const SKELETON_FADE_MS = 160;
export const SKELETON_PULSE_MS = 1600;
export const SKELETON_PULSE_OPACITY = 0.55;

export type LoaderStep = { after: number; shown: boolean } | null;

export function loaderStep({
  loading,
  shown,
  shownAt,
  now,
  delay = LOADER_DELAY_MS,
  minVisible = LOADER_MIN_MS,
}: {
  loading: boolean;
  shown: boolean;
  shownAt: number;
  now: number;
  delay?: number;
  minVisible?: number;
}): LoaderStep {
  if (loading && !shown) return { after: delay, shown: true };
  if (!loading && shown) return { after: Math.max(0, minVisible - (now - shownAt)), shown: false };
  return null;
}

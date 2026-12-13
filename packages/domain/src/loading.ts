export const SKELETON_PULSE_MS = 1600;
export const SKELETON_PULSE_OPACITY = 0.55;
export const IMAGE_FADE_MS = 160;
export const BUSY_HINT_DELAY_MS = 400;
export const BUSY_HINT_MIN_MS = 300;

export type RevealPhase = 'content' | 'skeleton' | 'error';

export function revealPhase({ hasData, failed }: { hasData: boolean; failed: boolean }): RevealPhase {
  if (hasData) return 'content';
  return failed ? 'error' : 'skeleton';
}

export type LoaderStep = { after: number; shown: boolean } | null;

export function loaderStep({
  loading,
  shown,
  shownAt,
  now,
  delay = BUSY_HINT_DELAY_MS,
  minVisible = BUSY_HINT_MIN_MS,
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

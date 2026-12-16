export const PULL_MARK = {
  slop: 8,
  claim: 4,
  distance: 128,
  size: 52,
  travel: 64,
  dots: 4,
  idleDot: 0.22,
  popScale: 1.18,
  popMs: 75,
  breathe: 0.05,
  breatheMs: 250,
  playAfterMs: 390,
  minPlayMs: 300,
} as const;

export function pullProgress(dragY: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (dragY - PULL_MARK.slop) / PULL_MARK.distance));
}

export function pullDotLight(progress: number, index: number): number {
  'worklet';
  return Math.min(1, Math.max(0, progress * PULL_MARK.dots - index));
}

export function pullDotsLit(progress: number): number {
  'worklet';
  return Math.min(PULL_MARK.dots, Math.max(0, Math.floor(progress * PULL_MARK.dots)));
}

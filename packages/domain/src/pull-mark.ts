export const PULL_MARK = {
  slop: 8,
  claim: 4,
  distance: 128,
  size: 40,
  travel: 56,
  dots: 4,
  idleDot: 0.22,
  pressMs: 90,
  pressScale: 0.72,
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

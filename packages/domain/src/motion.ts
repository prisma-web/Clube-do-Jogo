export type CubicBezier = readonly [number, number, number, number];

export const MOTION_EASINGS = {
  outExpo: [0.16, 1, 0.3, 1],
  outSoft: [0.22, 1, 0.36, 1],
  sheet: [0.32, 0.72, 0, 1],
  outQuad: [0.25, 0.46, 0.45, 0.94],
  linear: [0, 0, 1, 1],
} as const satisfies Record<string, CubicBezier>;

export type MotionEasing = keyof typeof MOTION_EASINGS;

export interface MotionTiming {
  duration: number;
  easing: MotionEasing;
}

export const MOTION_TIMINGS = {
  quick: { duration: 120, easing: 'outQuad' },
  push: { duration: 160, easing: 'outExpo' },
  fade: { duration: 200, easing: 'outQuad' },
  discloseOut: { duration: 200, easing: 'outSoft' },
  open: { duration: 240, easing: 'outExpo' },
  disclose: { duration: 300, easing: 'outExpo' },
  zoomOut: { duration: 300, easing: 'outSoft' },
  zoom: { duration: 340, easing: 'sheet' },
  glide: { duration: 460, easing: 'outExpo' },
} as const satisfies Record<string, MotionTiming>;

export type MotionTimingName = keyof typeof MOTION_TIMINGS;

export interface MotionSpring {
  duration: number;
  dampingRatio: number;
}

export const MOTION_SPRINGS = {
  release: { duration: 320, dampingRatio: 1 },
  snappy: { duration: 300, dampingRatio: 0.85 },
  bouncy: { duration: 500, dampingRatio: 0.7 },
} as const satisfies Record<string, MotionSpring>;

export type MotionSpringName = keyof typeof MOTION_SPRINGS;

export const MOTION_STAGGER_MS = 50;
export const MOTION_STAGGER_MAX = 12;
export const MOTION_REDUCED_MS = 120;
export const MOTION_CLOCK_MAX_STEP_MS = 50;
export const MOTION_GRID_MS = 50;

export const EFFECT_BUDGET = {
  persistentPerScreen: 2,
  dprCap: 2,
  ambientFps: 30,
} as const;

export function motionStagger(index: number, step: number = MOTION_STAGGER_MS): number {
  return Math.min(Math.max(0, index), MOTION_STAGGER_MAX) * step;
}

export function cssCubicBezier(easing: MotionEasing): string {
  return `cubic-bezier(${MOTION_EASINGS[easing].join(', ')})`;
}

export function loopPhase(clock: number, duration: number, offset = 0): number {
  'worklet';
  if (duration <= 0) return 0;
  const p = (clock / duration + offset) % 1;
  return p < 0 ? p + 1 : p;
}

export function pingPongPhase(clock: number, duration: number, offset = 0): number {
  'worklet';
  if (duration <= 0) return 0;
  const p = (clock / duration + offset) % 2;
  const q = p < 0 ? p + 2 : p;
  return q <= 1 ? q : 2 - q;
}

export function advanceMotionClock(clock: number, frameMs: number | null | undefined, maxStep?: number): number {
  'worklet';
  const cap = maxStep ?? MOTION_CLOCK_MAX_STEP_MS;
  const step = typeof frameMs === 'number' && Number.isFinite(frameMs) && frameMs > 0 ? Math.min(frameMs, cap) : 0;
  return clock + step;
}

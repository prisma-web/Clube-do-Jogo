import { QUICK_DECK_DIM, QUICK_DECK_ENTRANCE as E, QUICK_DECK_STACK } from '@clube-do-jogo/domain';

export interface CardPose {
  x: number;
  y: number;
  r: number;
  s: number;
}

export const PILE_GAP = 3.2;
export const PILE_PERSPECTIVE = 1100;
export const DEAL_DROP = 520;

export function entranceTotal(reduced: boolean): number {
  'worklet';
  return reduced ? E.reducedDuration : E.buttonsAt + E.buttonsStagger * 2 + E.buttonsDuration;
}

export function deckCardWidth(viewport: { width: number; height: number }): number {
  return Math.max(0, Math.min(viewport.width - 56, 360, (viewport.height - 236) * (63 / 88)));
}

export const FRONT_WARM_STEP_MS = 60;

export const WARM_OPACITY = 0.01;

export function sideOpacity(clock: number, depth: number, side: 'front' | 'back', showing: boolean): number {
  'worklet';
  if (showing) return 1;
  return side === 'front' && clock >= depth * FRONT_WARM_STEP_MS ? WARM_OPACITY : 0;
}

export const DEAL_MAX_STEP_MS = 50;

export function advanceDealClock(current: number, elapsed: number | null | undefined, total: number): number {
  'worklet';
  const step = Math.min(Math.max(0, elapsed ?? 0), DEAL_MAX_STEP_MS);
  return Math.min(total, Math.max(0, current) + step);
}

export function phase(t: number, start: number, duration: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (t - start) / duration));
}

export function stackPose(depth: number): CardPose {
  'worklet';
  const place = QUICK_DECK_STACK[Math.min(depth, QUICK_DECK_STACK.length - 1)];
  return { x: place.x, y: place.y, r: place.rotate, s: place.scale };
}

export function stackDim(depth: number): number {
  'worklet';
  return QUICK_DECK_DIM[Math.min(depth, QUICK_DECK_DIM.length - 1)];
}

export function tightPose(seed: number): CardPose {
  'worklet';
  return { x: ((seed % 7) - 3) * 0.5, y: (((seed >>> 3) % 5) - 2) * 0.5, r: (((seed >>> 6) % 9) - 4) * 0.35, s: 1 };
}

export function offPose(seed: number): CardPose {
  'worklet';
  const side = (seed >>> 4) % 2 ? 1 : -1;
  return { x: side * (40 + (seed % 60)), y: DEAL_DROP, r: side * (14 + ((seed >>> 8) % 16)), s: 0.92 };
}

export function mixPose(from: CardPose, to: CardPose, p: number): CardPose {
  'worklet';
  return { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, r: from.r + (to.r - from.r) * p, s: from.s + (to.s - from.s) * p };
}

function keyframes(p: number, at: readonly number[], values: readonly number[]): number {
  'worklet';
  if (p <= at[0]) return values[0];
  for (let i = 1; i < at.length; i++) {
    if (p <= at[i]) return values[i - 1] + ((values[i] - values[i - 1]) * (p - at[i - 1])) / (at[i] - at[i - 1]);
  }
  return values[values.length - 1];
}

const FLIP_AT = [0, 0.45, 0.78, 1];

export function flipPose(p: number): { angle: number; lift: number; tilt: number; scale: number } {
  'worklet';
  const z = keyframes(p, FLIP_AT, [0, 70, 20, 0]);
  const grow = keyframes(p, FLIP_AT, [1, 1 + E.flipLift, 1.03, 1]);
  return {
    angle: keyframes(p, FLIP_AT, [-180, -95, -14, 0]),
    lift: keyframes(p, FLIP_AT, [0, 30, 8, 0]),
    tilt: keyframes(p, FLIP_AT, [0, -4, 1.2, 0]),
    scale: grow * (PILE_PERSPECTIVE / (PILE_PERSPECTIVE - z)),
  };
}

export function pileDepthOffset(depth: number, angle: number): { x: number; scale: number } {
  'worklet';
  const radians = (angle * Math.PI) / 180;
  const z = -depth * PILE_GAP;
  return { x: z * Math.sin(radians), scale: PILE_PERSPECTIVE / (PILE_PERSPECTIVE - z * Math.cos(radians)) };
}

export function frontShowing(angle: number): boolean {
  'worklet';
  return angle > -90;
}

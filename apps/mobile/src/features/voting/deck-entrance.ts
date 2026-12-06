import { QUICK_DECK_ENTRANCE as E } from '@clube-do-jogo/domain';

export interface CardPose {
  x: number;
  y: number;
  r: number;
  s: number;
}

export const STACK_TILT = [0, -3, 2.5] as const;
export const STACK_DROP = 12;
export const STACK_SHRINK = 0.045;
export const STACK_DIM = 0.55;
export const PILE_GAP = 3.2;
export const PILE_PERSPECTIVE = 1100;

export function entranceTotal(reduced: boolean): number {
  'worklet';
  return reduced ? E.reducedDuration : E.buttonsAt + E.buttonsStagger * 2 + E.buttonsDuration;
}

export function phase(t: number, start: number, duration: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (t - start) / duration));
}

export function stackPose(depth: number): CardPose {
  'worklet';
  const level = Math.min(depth, 2);
  return { x: 0, y: level * STACK_DROP, r: STACK_TILT[level], s: 1 - level * STACK_SHRINK };
}

export function stackDim(depth: number): number {
  'worklet';
  return (Math.min(depth, 2) / 2) * STACK_DIM;
}

export function tightPose(seed: number): CardPose {
  'worklet';
  return { x: ((seed % 7) - 3) * 0.5, y: (((seed >>> 3) % 5) - 2) * 0.5, r: (((seed >>> 6) % 9) - 4) * 0.35, s: 1 };
}

export function offPose(seed: number, drop: number): CardPose {
  'worklet';
  const side = (seed >>> 4) % 2 ? 1 : -1;
  return { x: side * (40 + (seed % 60)), y: drop, r: side * (14 + ((seed >>> 8) % 16)), s: 0.92 };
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
  const lift = keyframes(p, FLIP_AT, [0, 30, 8, 0]);
  const near = keyframes(p, FLIP_AT, [0, 1, 0.3, 0]);
  return {
    angle: keyframes(p, FLIP_AT, [-180, -95, -14, 0]),
    lift,
    tilt: keyframes(p, FLIP_AT, [0, -4, 1.2, 0]),
    scale: 1 + near * (E.flipLift + 0.068),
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

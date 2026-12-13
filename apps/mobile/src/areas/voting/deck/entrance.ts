import { QUICK_DECK_TILT, quickDeckCardRotation } from '@clube-do-jogo/domain';
import { DECK_STYLE, DECK_TIMELINE as E } from './style';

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

export function impactTime(t: number, at: number, hold: number): number {
  'worklet';
  return t < at ? t : Math.max(at, t - hold);
}

export function stackPose(depth: number): CardPose {
  'worklet';
  const place = DECK_STYLE.stack[Math.min(depth, DECK_STYLE.stack.length - 1)];
  return { x: place.x, y: place.y, r: place.rotate, s: place.scale };
}

export function stackDim(depth: number): number {
  'worklet';
  return DECK_STYLE.dim[Math.min(depth, DECK_STYLE.dim.length - 1)];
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

export type Step =
  | { translateX: number }
  | { translateY: number }
  | { rotate: number }
  | { rotateX: number }
  | { rotateY: number }
  | { scale: number }
  | { perspective: number };

const RAD = Math.PI / 180;
export const STACK_PERSPECTIVE = 900;

export function riseDrop(t: number): number {
  'worklet';
  const { hidden, crouch } = DECK_STYLE.charge;
  const p = phase(t, E.chargeAt, E.dealStart - E.chargeAt);
  const peek = phase(p, 0.2, 0.55);
  const back = phase(p, 0.75, 0.25);
  return hidden * (1 - peek * (2 - peek)) + crouch * back * back;
}

export function cardPose(t: number, depth: number, seed: number, deal: (p: number) => number, fan: (p: number) => number): CardPose {
  'worklet';
  const from = offPose(seed);
  const dealt = mixPose({ ...from, y: from.y + riseDrop(t) }, tightPose(seed), deal(phase(t, E.dealStart + depth * E.dealStagger, E.dealDuration)));
  return mixPose(dealt, stackPose(depth), fan(phase(t, E.fanAt, E.fanDuration)));
}

export function pileSteps(t: number, depth: number, side: 'front' | 'back', pose: CardPose, width: number, height: number): Step[] {
  'worklet';
  const flip = flipPose(phase(t, E.flipAt, E.flipDuration));
  const thick = pileDepthOffset(depth, flip.angle);
  const pivot = height / 2;
  return [
    { translateX: width / 2 },
    { translateY: height / 2 },
    { perspective: PILE_PERSPECTIVE },
    { translateY: -flip.lift },
    { rotate: flip.tilt * RAD },
    { scale: flip.scale * thick.scale },
    { translateX: thick.x },
    { rotateY: (flip.angle + (side === 'back' ? 180 : 0)) * RAD },
    { translateX: pose.x },
    { translateY: pose.y + pivot },
    { rotate: pose.r * RAD },
    { scale: pose.s },
    { translateY: -pivot },
    { translateX: -width / 2 },
    { translateY: -height / 2 },
  ];
}

export interface StackMotion {
  px: number;
  py: number;
  pr: number;
  ps: number;
  x: number;
  y: number;
  gx?: number;
  gy?: number;
}

export function clampUnit(value: number): number {
  'worklet';
  return Math.max(-1, Math.min(1, value));
}

export function cardTilt(x: number, y: number, lively: boolean, reduced: boolean): { nx: number; ny: number } {
  'worklet';
  if (!lively) return { nx: 0, ny: 0 };
  if (reduced) return { nx: 0.22, ny: -0.16 };
  return { nx: clampUnit(x / 180), ny: clampUnit(y / 260) };
}

export function stackSteps(m: StackMotion, lively: boolean, reduced: boolean, width: number, height: number): Step[] {
  'worklet';
  const tilt = cardTilt(m.x, m.y, lively, reduced);
  return [
    { translateX: width / 2 },
    { translateY: height },
    { translateX: m.px },
    { translateY: m.py },
    { rotate: m.pr * RAD },
    { scale: m.ps },
    { translateX: m.x },
    { translateY: m.y },
    { rotate: quickDeckCardRotation(m.x) * RAD },
    { perspective: STACK_PERSPECTIVE },
    { rotateX: reduced ? 0 : -tilt.ny * QUICK_DECK_TILT.y * RAD },
    { rotateY: reduced ? 0 : tilt.nx * QUICK_DECK_TILT.x * RAD },
    { translateY: -height / 2 },
    { rotateX: -(m.gy ?? 0) * DECK_STYLE.tilt.degrees * RAD },
    { rotateY: (m.gx ?? 0) * DECK_STYLE.tilt.degrees * RAD },
    { translateY: height / 2 },
    { translateX: -width / 2 },
    { translateY: -height },
  ];
}

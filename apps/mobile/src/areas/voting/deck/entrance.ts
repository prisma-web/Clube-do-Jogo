import {
  DECK_CARD_GAP,
  DECK_PERSPECTIVE,
  deckBuildPose,
  deckFlipPose,
  mixPose,
  phase,
  QUICK_DECK_ENTRANCE as E,
  QUICK_DECK_TILT,
  quickDeckCardRotation,
  type DeckCardPose,
  type DeckPose,
} from '@clube-do-jogo/domain';
import { DECK_STYLE } from './style';

export function stackPose(depth: number): DeckPose {
  'worklet';
  const place = DECK_STYLE.stack[Math.min(depth, DECK_STYLE.stack.length - 1)];
  return { x: place.x, y: place.y, r: place.rotate, s: place.scale };
}

export function stackDim(depth: number): number {
  'worklet';
  return DECK_STYLE.dim[Math.min(depth, DECK_STYLE.dim.length - 1)];
}

export function pileDepthOffset(depth: number, angle: number): { x: number; scale: number } {
  'worklet';
  const radians = (angle * Math.PI) / 180;
  const z = -depth * DECK_CARD_GAP;
  return { x: z * Math.sin(radians), scale: DECK_PERSPECTIVE / (DECK_PERSPECTIVE - z * Math.cos(radians)) };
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

export function cardPose(t: number, depth: number, seed: number, height: number, fan: (p: number) => number): DeckCardPose {
  'worklet';
  const built = deckBuildPose(t, depth, seed, height);
  return { ...built, ...mixPose(built, stackPose(depth), fan(phase(t, E.fanAt, E.fanDuration))) };
}

export function pileSteps(t: number, depth: number, side: 'front' | 'back', pose: DeckPose, width: number, height: number): Step[] {
  'worklet';
  const flip = deckFlipPose(phase(t, E.flipAt, E.flipDuration));
  const thick = pileDepthOffset(depth, flip.angle);
  const pivot = height / 2;
  return [
    { translateX: width / 2 },
    { translateY: height / 2 },
    { perspective: DECK_PERSPECTIVE },
    { translateY: -flip.lift },
    { rotate: flip.tilt * RAD },
    { scale: flip.grow * (DECK_PERSPECTIVE / (DECK_PERSPECTIVE - flip.z)) * thick.scale },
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
    { rotateY: -(m.gx ?? 0) * DECK_STYLE.tilt.degrees * RAD },
    { translateY: height / 2 },
    { translateX: -width / 2 },
    { translateY: -height },
  ];
}

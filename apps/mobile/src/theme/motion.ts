import { Easing, type EasingFunction, type EasingFunctionFactory, type WithSpringConfig } from 'react-native-reanimated';
import { MOTION_EASINGS, MOTION_SPRINGS, MOTION_TIMINGS, type MotionEasing, type MotionSpringName, type MotionTimingName } from '@clube-do-jogo/domain';

const curve = (name: MotionEasing): EasingFunctionFactory => {
  const [x1, y1, x2, y2] = MOTION_EASINGS[name];
  return Easing.bezier(x1, y1, x2, y2);
};

export const easing = {
  outExpo: curve('outExpo'),
  outSoft: curve('outSoft'),
  sheet: curve('sheet'),
  outQuad: Easing.out(Easing.quad),
  linear: Easing.linear,
} satisfies Record<MotionEasing, EasingFunction | EasingFunctionFactory>;

export const easeOutExpo = easing.outExpo;
export const easeOutSoft = easing.outSoft;
export const easeSheet = easing.sheet;

export const timing = Object.fromEntries(
  Object.entries(MOTION_TIMINGS).map(([name, value]) => [name, { duration: value.duration, easing: easing[value.easing] }]),
) as Record<MotionTimingName, { duration: number; easing: EasingFunction | EasingFunctionFactory }>;

export const spring = Object.fromEntries(Object.entries(MOTION_SPRINGS).map(([name, value]) => [name, { ...value }])) as Record<MotionSpringName, WithSpringConfig>;

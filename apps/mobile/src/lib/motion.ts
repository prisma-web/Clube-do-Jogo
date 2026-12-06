import { Easing } from 'react-native-reanimated';

export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const TAP_TIMING = { duration: 240, easing: EASE_OUT } as const;
export const PRESS_TIMING = { duration: 120, easing: EASE_OUT } as const;
export const RELEASE_SPRING = { duration: 420, dampingRatio: 1 } as const;

export const HOLD_MS = 350;

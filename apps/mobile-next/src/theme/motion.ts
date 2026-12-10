import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated';

export const easeOutExpo = Easing.bezier(0.16, 1, 0.3, 1);
export const easeOutSoft = Easing.bezier(0.22, 1, 0.36, 1);
export const easeSheet = Easing.bezier(0.32, 0.72, 0, 1);

export const timing = {
  open: { duration: 240, easing: easeOutExpo },
  fade: { duration: 200, easing: Easing.out(Easing.quad) },
  disclose: { duration: 300, easing: easeOutExpo },
  discloseOut: { duration: 200, easing: easeOutSoft },
  zoom: { duration: 340, easing: easeSheet },
  zoomOut: { duration: 300, easing: easeOutSoft },
  push: { duration: 160, easing: easeOutExpo },
  glide: { duration: 460, easing: easeOutExpo },
  quick: { duration: 120, easing: Easing.out(Easing.quad) },
} satisfies Record<string, WithTimingConfig>;

export const spring = {
  release: { duration: 320, dampingRatio: 1 },
  snappy: { duration: 300, dampingRatio: 0.85 },
  bouncy: { duration: 500, dampingRatio: 0.7 },
} satisfies Record<string, WithSpringConfig>;

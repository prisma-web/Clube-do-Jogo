export const SWIPE_DISMISS_RATIO = 0.35;
export const SWIPE_DISMISS_VELOCITY = 500;
export const SWIPE_DISMISS_MIN = 24;
export const SWIPE_DISMISS_SLOP = 8;

export function swipeDismissDirection(moved: number, velocity: number, width: number): -1 | 0 | 1 {
  'worklet';
  const direction = moved > 0 ? 1 : -1;
  const distance = moved * direction;
  const speed = velocity * direction;
  if (distance < SWIPE_DISMISS_MIN || speed <= -SWIPE_DISMISS_VELOCITY) return 0;
  if (speed >= SWIPE_DISMISS_VELOCITY) return direction;
  return width > 0 && distance > width * SWIPE_DISMISS_RATIO ? direction : 0;
}

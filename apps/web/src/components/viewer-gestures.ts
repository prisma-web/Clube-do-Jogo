export const SWIPE_COMMIT_FRACTION = 0.22;
export const SWIPE_COMMIT_SPEED = 0.45;
export const DISMISS_DISTANCE = 110;
export const DISMISS_SPEED = 0.55;
export const INFO_PULL_DISTANCE = 70;
export const TAP_DELAY_MS = 260;
export const DOUBLE_TAP_DISTANCE = 40;

export function swipeTarget(offset: number, speed: number, width: number): -1 | 0 | 1 {
  if ((offset < -width * SWIPE_COMMIT_FRACTION || speed < -SWIPE_COMMIT_SPEED) && speed < 0.2) return 1;
  if ((offset > width * SWIPE_COMMIT_FRACTION || speed > SWIPE_COMMIT_SPEED) && speed > -0.2) return -1;
  return 0;
}

export function verticalRelease(dy: number, speed: number): "close" | "info" | "rest" {
  if ((dy > DISMISS_DISTANCE && speed > -0.1) || speed > DISMISS_SPEED) return "close";
  if (dy < -INFO_PULL_DISTANCE && speed < 0.1) return "info";
  return "rest";
}

export function isDoubleTap(
  previous: { t: number; x: number; y: number } | null,
  current: { t: number; x: number; y: number },
) {
  return Boolean(
    previous &&
      current.t - previous.t < TAP_DELAY_MS &&
      Math.hypot(current.x - previous.x, current.y - previous.y) < DOUBLE_TAP_DISTANCE,
  );
}

const DISMISS_SHRINK = 0.25;
const DISMISS_FADE = 0.85;
const SETTLE_RATE = 16;
const MAX_CARRIED_SPEED = 1200;

export function dismissFrame(dx: number, dy: number, grab: { x: number; y: number }, height: number) {
  const pulled = dy > 0 ? dy : dy * 0.3;
  const progress = Math.min(1, Math.abs(pulled) / Math.max(1, height * 0.45));
  const scale = 1 - progress * DISMISS_SHRINK;
  return {
    x: dx + grab.x * (1 - scale),
    y: pulled + grab.y * (1 - scale),
    scale,
    shade: 1 - progress * DISMISS_FADE,
  };
}

export function carriedSpeed(speed: number, distance: number) {
  const limit = speed * distance > 0 ? Math.min(MAX_CARRIED_SPEED, Math.abs(distance) * SETTLE_RATE) : MAX_CARRIED_SPEED;
  return Math.max(-limit, Math.min(limit, speed));
}

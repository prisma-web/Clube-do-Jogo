export interface TabStartInput {
  from: number;
  barTop: number;
  headerBottom: number;
}

export function tabStartScroll({ from, barTop, headerBottom }: TabStartInput): number {
  const start = Math.max(0, Math.round(barTop - headerBottom));
  return from > start ? start : from;
}

export const SWIPE_CLAIM_PX = 10;
export const SWIPE_COMMIT_PX = 72;
export const SWIPE_FLICK_PX = 28;
export const SWIPE_FLICK_SPEED = 0.45;

export type SwipeAxis = "x" | "y" | null;

export function swipeAxis(dx: number, dy: number): SwipeAxis {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < SWIPE_CLAIM_PX && ay < SWIPE_CLAIM_PX) return null;
  return ax > ay * 1.2 ? "x" : "y";
}

export function swipeTarget({ dx, ms, width, index, count }: { dx: number; ms: number; width: number; index: number; count: number }): number | null {
  const distance = Math.abs(dx);
  const far = distance >= Math.min(SWIPE_COMMIT_PX, width * 0.25);
  const flick = distance >= SWIPE_FLICK_PX && distance / Math.max(ms, 1) >= SWIPE_FLICK_SPEED;
  if (!far && !flick) return null;
  const next = index + (dx < 0 ? 1 : -1);
  return next >= 0 && next < count ? next : null;
}

export function swipeOffset(dx: number, index: number, count: number): number {
  const past = (dx > 0 && index === 0) || (dx < 0 && index === count - 1);
  return past ? dx / 4 : dx;
}

export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

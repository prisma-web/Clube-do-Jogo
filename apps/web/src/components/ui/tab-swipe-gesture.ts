export const TAB_SWIPE = {
  edge: 20,
  slop: 10,
  follow: 0.5,
  resist: 0.18,
  enter: 72,
  commitShare: 0.3,
  flickSpeed: 0.35,
  flickDistance: 32,
  lockRatio: 1.5,
  scrollTolerance: 2,
  velocityWindow: 100,
} as const;

export interface FollowInput {
  dx: number;
  index: number;
  count: number;
  width: number;
  reduced: boolean;
}

export interface FollowResult {
  can: boolean;
  x: number;
  opacity: number;
}

export function followFinger({ dx, index, count, width, reduced }: FollowInput): FollowResult {
  const can = dx < 0 ? index < count - 1 : dx > 0 ? index > 0 : false;
  const w = width > 0 ? width : 1;
  if (reduced) return { can, x: 0, opacity: can ? 1 - Math.min(Math.abs(dx) / w, 1) * 0.5 : 1 };
  if (!can) return { can, x: (dx * TAB_SWIPE.resist) / (1 + Math.abs(dx) / w), opacity: 1 };
  const x = dx * TAB_SWIPE.follow;
  return { can, x, opacity: 1 - Math.min(Math.abs(x) / w, 1) * 0.6 };
}

export type SwipeLock = "pending" | "horizontal" | "abandon";

export function lockDirection(dx: number, dy: number, scrolled: number): SwipeLock {
  if (Math.hypot(dx, dy) < TAB_SWIPE.slop) return "pending";
  if (Math.abs(dx) < Math.abs(dy) * TAB_SWIPE.lockRatio || Math.abs(scrolled) > TAB_SWIPE.scrollTolerance) return "abandon";
  return "horizontal";
}

export function releaseVelocity(samples: ReadonlyArray<readonly [number, number]>, now: number): number {
  const first = samples.find(([ts]) => now - ts < TAB_SWIPE.velocityWindow) ?? samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || last[0] <= first[0]) return 0;
  return (last[1] - first[1]) / (last[0] - first[0]);
}

export function shouldCommit({ dx, velocity, width, can }: { dx: number; velocity: number; width: number; can: boolean }): boolean {
  if (!can) return false;
  if (Math.abs(dx) > width * TAB_SWIPE.commitShare) return true;
  return Math.abs(velocity) > TAB_SWIPE.flickSpeed && Math.abs(dx) > TAB_SWIPE.flickDistance && Math.sign(velocity) === Math.sign(dx);
}

export function entranceOffset(dir: 1 | -1, width: number): number {
  return dir * Math.min(TAB_SWIPE.enter, width * 0.2);
}

export interface TabScrollInput {
  from: number;
  barTop: number;
  barBottom: number;
  headerBottom: number;
  kept: number | undefined;
  swiped: boolean;
}

export function tabScrollTarget({ from, barTop, barBottom, headerBottom, kept, swiped }: TabScrollInput): number {
  const start = Math.max(0, barTop - headerBottom);
  const barHidden = from >= barBottom - headerBottom;
  if (!barHidden && !(swiped && from >= start - 1)) return from;
  return Math.max(start, kept ?? start);
}

export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

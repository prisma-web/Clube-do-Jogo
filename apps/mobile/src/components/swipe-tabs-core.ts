export const SWIPE_EDGE = 20;
export const SWIPE_ACTIVATE = 10;
export const SWIPE_FAIL = 16;
export const SWIPE_FOLLOW = 0.5;
export const SWIPE_RESIST = 0.18;
export const SWIPE_COMMIT_RATIO = 0.3;
export const SWIPE_FLICK_VELOCITY = 350;
export const SWIPE_FLICK_MIN_DISTANCE = 32;
export const SWIPE_ENTRANCE = 72;
export const SWIPE_LEAVE = 48;

export function isNearScreenEdge(x: number, screenWidth: number): boolean {
  'worklet';
  return x < SWIPE_EDGE || x > screenWidth - SWIPE_EDGE;
}

export function isSidewaysDrag(dx: number, dy: number): boolean {
  return Math.abs(dx) >= SWIPE_ACTIVATE && Math.abs(dx) > Math.abs(dy);
}

export function swipeNeighbour(index: number, count: number, dx: number): number | null {
  'worklet';
  if (dx === 0) return null;
  const next = dx < 0 ? index + 1 : index - 1;
  return next >= 0 && next < count ? next : null;
}

export function swipePanelOffset(dx: number, width: number, hasNeighbour: boolean): number {
  'worklet';
  if (hasNeighbour) return dx * SWIPE_FOLLOW;
  return (dx * SWIPE_RESIST) / (1 + Math.abs(dx) / Math.max(1, width));
}

export function swipePanelOpacity(offset: number, width: number): number {
  'worklet';
  return 1 - Math.min(Math.abs(offset) / Math.max(1, width), 1) * 0.6;
}

export function swipeCommitIndex(index: number, count: number, dx: number, velocityX: number, width: number): number {
  'worklet';
  const next = swipeNeighbour(index, count, dx);
  if (next === null) return index;
  const far = Math.abs(dx) > width * SWIPE_COMMIT_RATIO;
  const flick = Math.abs(velocityX) > SWIPE_FLICK_VELOCITY && Math.abs(dx) > SWIPE_FLICK_MIN_DISTANCE && Math.sign(velocityX) === Math.sign(dx);
  return far || flick ? next : index;
}

export function swipeEntranceOffset(width: number, direction: 1 | -1): number {
  'worklet';
  return direction * Math.min(SWIPE_ENTRANCE, width * 0.2);
}

export function swipeLeaveOffset(offset: number, direction: 1 | -1): number {
  'worklet';
  return offset - direction * SWIPE_LEAVE;
}

const TAB_BAR_ROOM = 80;

export function panelStartOffset(offset: number, panelTop: number): number | null {
  return offset > panelTop ? Math.max(0, panelTop - TAB_BAR_ROOM) : null;
}

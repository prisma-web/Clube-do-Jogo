export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Area extends Size {
  top: number;
  bottom: number;
}

export const DOCK_BELOW = 0.85;
export const UNDOCK_FROM = 0.9;
export const MINI_MARGIN = 12;
export const MINI_SHARE = 0.55;
export const MINI_MIN = 180;
export const MINI_MAX = 260;
export const FLING_SECONDS = 0.2;

export function videoSize(width: number): Size {
  return { width, height: Math.round((width * 9) / 16) };
}

export function miniSize(width: number): Size {
  const mini = Math.round(Math.min(MINI_MAX, Math.max(MINI_MIN, width * MINI_SHARE)));
  return { width: mini, height: Math.round((mini * 9) / 16) };
}

export function shouldDock(scrolled: number, height: number, docked: boolean, playing: boolean): boolean {
  'worklet';
  const visible = 1 - Math.max(0, scrolled) / height;
  return playing && visible < (docked ? UNDOCK_FROM : DOCK_BELOW);
}

export function cornerPoint(corner: Corner, area: Area, mini: Size): Point {
  'worklet';
  const x = corner === 'top-left' || corner === 'bottom-left' ? MINI_MARGIN : area.width - mini.width - MINI_MARGIN;
  const y = corner === 'top-left' || corner === 'top-right' ? area.top + MINI_MARGIN : area.height - area.bottom - mini.height - MINI_MARGIN;
  return { x, y };
}

export function projected(at: Point, velocity: Point): Point {
  'worklet';
  return { x: at.x + velocity.x * FLING_SECONDS, y: at.y + velocity.y * FLING_SECONDS };
}

export function nearestCorner(at: Point, area: Area, mini: Size): Corner {
  'worklet';
  const top = area.top + MINI_MARGIN;
  const bottom = area.height - area.bottom - mini.height - MINI_MARGIN;
  const vertical = at.y - top < bottom - at.y ? 'top' : 'bottom';
  const horizontal = at.x + mini.width / 2 < area.width / 2 ? 'left' : 'right';
  return `${vertical}-${horizontal}`;
}

export function thrownAway(at: Point, area: Area, mini: Size): boolean {
  'worklet';
  const x = at.x + mini.width / 2;
  const y = at.y + mini.height / 2;
  return x < 0 || x > area.width || y > area.height;
}

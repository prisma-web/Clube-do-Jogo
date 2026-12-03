export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;
export const PAGE_GAP = 16;
export const PAGE_COMMIT_FRACTION = 0.22;
export const PAGE_COMMIT_VELOCITY = 450;
export const EDGE_RESISTANCE = 1 / 3;
export const DISMISS_DISTANCE = 110;
export const DISMISS_VELOCITY = 550;
export const DISMISS_FADE_DISTANCE = 500;
export const DISMISS_MIN_SCALE = 0.75;

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export function clampZoom(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) return MIN_ZOOM;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100));
}

export function containedSize(viewport: Size, image: Size | null): Size {
  'worklet';
  if (!image || image.width <= 0 || image.height <= 0) return viewport;
  const ratio = Math.min(viewport.width / image.width, viewport.height / image.height);
  return { width: image.width * ratio, height: image.height * ratio };
}

export function clampPan(pan: Point, zoom: number, viewport: Size, image: Size | null): Point {
  'worklet';
  if (zoom <= MIN_ZOOM) return { x: 0, y: 0 };
  const rendered = containedSize(viewport, image);
  const maxX = Math.max(0, (rendered.width * zoom - viewport.width) / 2);
  const maxY = Math.max(0, (rendered.height * zoom - viewport.height) / 2);
  const clamp = (value: number, max: number) => (max === 0 ? 0 : Math.max(-max, Math.min(max, value)));
  return { x: clamp(pan.x, maxX), y: clamp(pan.y, maxY) };
}

export function pageStride(width: number): number {
  'worklet';
  return width + PAGE_GAP;
}

export function pagerDrag(dx: number, index: number, count: number): number {
  'worklet';
  const pastStart = index <= 0 && dx > 0;
  const pastEnd = index >= count - 1 && dx < 0;
  return pastStart || pastEnd ? dx * EDGE_RESISTANCE : dx;
}

export function pagerTarget(index: number, count: number, dx: number, velocityX: number, width: number): number {
  'worklet';
  const far = Math.abs(dx) > width * PAGE_COMMIT_FRACTION;
  const flung = Math.abs(velocityX) > PAGE_COMMIT_VELOCITY && Math.sign(velocityX) === Math.sign(dx);
  if (!far && !flung) return index;
  const next = index + (dx < 0 ? 1 : -1);
  return Math.max(0, Math.min(count - 1, next));
}

export function pinchPan(startPan: Point, startZoom: number, startFocal: Point, focal: Point, zoom: number): Point {
  'worklet';
  const ratio = zoom / startZoom;
  return {
    x: focal.x - (startFocal.x - startPan.x) * ratio,
    y: focal.y - (startFocal.y - startPan.y) * ratio,
  };
}

export function doubleTapTarget(point: Point, zoom: number, viewport: Size, image: Size | null): { zoom: number; pan: Point } {
  'worklet';
  if (zoom > MIN_ZOOM + 0.01) return { zoom: MIN_ZOOM, pan: { x: 0, y: 0 } };
  const next = DOUBLE_TAP_ZOOM;
  const pan = { x: -point.x * (next - 1), y: -point.y * (next - 1) };
  return { zoom: next, pan: clampPan(pan, next, viewport, image) };
}

export function dismissProgress(dy: number, height: number): { backdrop: number; scale: number } {
  'worklet';
  const distance = Math.abs(dy);
  const backdrop = Math.max(0, 1 - distance / DISMISS_FADE_DISTANCE);
  const travel = height > 0 ? Math.min(1, distance / height) : 0;
  return { backdrop, scale: 1 - travel * (1 - DISMISS_MIN_SCALE) };
}

export function shouldDismiss(dy: number, velocityY: number): boolean {
  'worklet';
  return Math.abs(dy) > DISMISS_DISTANCE || (Math.abs(velocityY) > DISMISS_VELOCITY && Math.sign(velocityY) === Math.sign(dy));
}

export function galleryCounter(index: number, count: number): string {
  return `${index + 1} de ${count}`;
}

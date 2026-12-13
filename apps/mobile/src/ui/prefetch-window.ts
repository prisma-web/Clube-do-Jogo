export const GALLERY_PREFETCH = 3;
export const VIEWER_PREFETCH_RADIUS = 1;

export function prefetchWindow<T>(items: readonly T[], index: number, radius: number): T[] {
  if (!items.length) return [];
  const at = Math.min(Math.max(0, Math.trunc(index) || 0), items.length - 1);
  return items.slice(Math.max(0, at - radius), Math.min(items.length, at + radius + 1));
}

export function prefetchHead<T>(items: readonly T[], count = GALLERY_PREFETCH): T[] {
  return items.slice(0, Math.max(0, count));
}

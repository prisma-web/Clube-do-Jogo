export const GALLERY_PREFETCH = 3;

export function nearPage(page: number, open: number): boolean {
  return Math.abs(page - open) <= 1;
}

export function prefetchHead<T>(items: readonly T[], count = GALLERY_PREFETCH): T[] {
  return items.slice(0, Math.max(0, count));
}

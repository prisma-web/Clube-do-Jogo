import { freeOrderLabels } from './labels';
import { SHELF_ORDER_LABELS } from './shelf-filters';

export interface ListedGame {
  game: { id: string };
  position: number;
}

export type ListOrder = 'free' | 'recent' | 'year' | 'title';

export const LIST_ORDER_LABELS: Record<ListOrder, string> = {
  free: SHELF_ORDER_LABELS.free,
  recent: SHELF_ORDER_LABELS.recent,
  year: SHELF_ORDER_LABELS.year,
  title: SHELF_ORDER_LABELS.title,
};

export const LIST_ORDER_HINTS: Partial<Record<ListOrder, string>> = {
  free: freeOrderLabels.freeHint,
  recent: freeOrderLabels.listRecentHint,
};

export function listOrderOf(saved: string | null | undefined): ListOrder {
  return (Object.keys(LIST_ORDER_LABELS) as ListOrder[]).find((order) => order === saved) ?? 'free';
}

interface SortableListed extends ListedGame {
  game: { id: string; title: string; release_year?: number | null };
  added_at?: string;
}

export function sortListEntries<T extends SortableListed>(items: readonly T[], order: ListOrder): T[] {
  const byPosition = (a: T, b: T) => a.position - b.position;
  const byTitle = (a: T, b: T) => a.game.title.localeCompare(b.game.title, 'pt-BR') || byPosition(a, b);
  const compare: Record<ListOrder, (a: T, b: T) => number> = {
    free: byPosition,
    recent: (a, b) => (b.added_at ?? '').localeCompare(a.added_at ?? '') || byPosition(a, b),
    year: (a, b) => (b.game.release_year ?? 0) - (a.game.release_year ?? 0) || byTitle(a, b),
    title: byTitle,
  };
  return [...items].sort(compare[order]);
}

export function renumberListEntries<T extends ListedGame>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ ...item, position: index + 1 }));
}

export function sameListOrder(next: readonly ListedGame[], previous: readonly ListedGame[]): boolean {
  return next.length === previous.length && next.every((item, index) => item.game.id === previous[index]?.game.id);
}

export function withListEntry<T extends ListedGame>(items: readonly T[], entry: Omit<T, 'position'>, position?: number, top = false): { items: T[]; entry: T | null } {
  if (items.some((item) => item.game.id === entry.game.id)) return { items: [...items], entry: null };
  if (top && position === undefined && items.length > 0) {
    const placed = { ...entry, position: 1 } as T;
    return { items: [placed, ...items.map((item) => ({ ...item, position: item.position + 1 }))], entry: placed };
  }
  const placed = { ...entry, position: position ?? (items[items.length - 1]?.position ?? 0) + 1 } as T;
  return { items: [...items, placed].sort((a, b) => a.position - b.position), entry: placed };
}

export function withoutListEntry<T extends ListedGame>(items: readonly T[], gameId: string): T[] {
  return items.filter((item) => item.game.id !== gameId);
}

export function listCoverSummary<G>(items: readonly { game: G }[], covers = 5): { item_count: number; covers: G[] } {
  return { item_count: items.length, covers: items.slice(0, covers).map((item) => item.game) };
}

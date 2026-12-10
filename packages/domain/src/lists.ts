export interface ListedGame {
  game: { id: string };
  position: number;
}

export function renumberListEntries<T extends ListedGame>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ ...item, position: index + 1 }));
}

export function sameListOrder(next: readonly ListedGame[], previous: readonly ListedGame[]): boolean {
  return next.length === previous.length && next.every((item, index) => item.game.id === previous[index]?.game.id);
}

export function withListEntry<T extends ListedGame>(items: readonly T[], entry: Omit<T, 'position'>, position?: number): { items: T[]; entry: T | null } {
  if (items.some((item) => item.game.id === entry.game.id)) return { items: [...items], entry: null };
  const placed = { ...entry, position: position ?? (items[items.length - 1]?.position ?? 0) + 1 } as T;
  return { items: [...items, placed].sort((a, b) => a.position - b.position), entry: placed };
}

export function withoutListEntry<T extends ListedGame>(items: readonly T[], gameId: string): T[] {
  return items.filter((item) => item.game.id !== gameId);
}

export function listCoverSummary<G>(items: readonly { game: G }[], covers = 5): { item_count: number; covers: G[] } {
  return { item_count: items.length, covers: items.slice(0, covers).map((item) => item.game) };
}

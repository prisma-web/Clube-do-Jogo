import type { GameStatus } from './diary';

export type ShelfOrder = 'recent' | 'title' | 'year' | 'rating';

export interface ShelfFilters {
  status: GameStatus | null;
  favorites: boolean;
  platformId: number | null;
  genre: string | null;
  year: number | null;
  minRating: number | null;
  text: string;
  order: ShelfOrder;
}

export interface FilterableShelfEntry {
  status: GameStatus | null;
  rating: number | null;
  updated_at: string;
  game: {
    id: string;
    title: string;
    release_year?: number | null;
    genres?: string[] | null;
    platform_ids?: number[] | null;
  };
}

export interface LibraryEntry<G> {
  game: G;
  status: GameStatus | null;
  rating: number | null;
  liked?: boolean;
  updated_at: string;
}

export function libraryEntries<G extends { id: string }>(
  shelf: readonly LibraryEntry<G>[],
  favorites: ReadonlyArray<{ game: G; created_at: string }>,
): LibraryEntry<G>[] {
  const shelved = new Set(shelf.map(({ game }) => game.id));
  return [
    ...shelf,
    ...favorites
      .filter(({ game }) => !shelved.has(game.id))
      .map(({ game, created_at }) => ({ game, status: null, rating: null, liked: false, updated_at: created_at })),
  ];
}

export const EMPTY_SHELF_FILTERS: ShelfFilters = {
  status: null,
  favorites: false,
  platformId: null,
  genre: null,
  year: null,
  minRating: null,
  text: '',
  order: 'recent',
};

export const SHELF_MIN_RATINGS: readonly number[] = [10, 9, 8, 7, 6, 4, 2];

export const SHELF_ORDER_LABELS: Record<ShelfOrder, string> = {
  recent: 'Atualizados recentemente',
  title: 'Título: A–Z',
  year: 'Lançamento mais recente',
  rating: 'Maior nota',
};

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();

export function filterShelf<T extends FilterableShelfEntry>(
  entries: readonly T[],
  filters: ShelfFilters,
  favoriteIds: ReadonlySet<string>,
): T[] {
  const text = fold(filters.text);
  const byTitle = (a: T, b: T) => a.game.title.localeCompare(b.game.title, 'pt-BR');
  const compare: Record<ShelfOrder, (a: T, b: T) => number> = {
    recent: (a, b) => b.updated_at.localeCompare(a.updated_at),
    title: byTitle,
    year: (a, b) => (b.game.release_year ?? 0) - (a.game.release_year ?? 0) || byTitle(a, b),
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byTitle(a, b),
  };
  return entries
    .filter(({ game, rating, status }) =>
      (!filters.status || status === filters.status) &&
      (!filters.favorites || favoriteIds.has(game.id)) &&
      (filters.platformId === null || Boolean(game.platform_ids?.includes(filters.platformId))) &&
      (!filters.genre || Boolean(game.genres?.includes(filters.genre))) &&
      (filters.year === null || game.release_year === filters.year) &&
      (filters.minRating === null || (rating ?? 0) >= filters.minRating) &&
      (!text || fold(game.title).includes(text)))
    .sort(compare[filters.order]);
}

export function shelfFacets(entries: readonly FilterableShelfEntry[]): { genres: string[]; years: number[]; platformIds: number[] } {
  return {
    genres: [...new Set(entries.flatMap(({ game }) => game.genres ?? []))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    years: [...new Set(entries.flatMap(({ game }) => game.release_year ?? []))].sort((a, b) => b - a),
    platformIds: [...new Set(entries.flatMap(({ game }) => game.platform_ids ?? []))],
  };
}

export function activeShelfFilters(filters: ShelfFilters): number {
  return [filters.platformId, filters.genre, filters.year, filters.minRating].filter(value => value !== null).length;
}

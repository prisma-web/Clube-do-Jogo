import type { GameStatus } from './diary';
import { freeOrderCompare, NO_PLACEMENTS, type ShelfPlacements } from './free-order';
import { freeOrderLabels } from './labels';

export type ShelfOrder = 'free' | 'recent' | 'title' | 'year' | 'rating';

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
  favorited_at?: string;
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
  favorited_at?: string;
}

export function libraryEntries<G extends { id: string }>(
  shelf: readonly LibraryEntry<G>[],
  favorites: ReadonlyArray<{ game: G; created_at: string }>,
): LibraryEntry<G>[] {
  const shelved = new Set(shelf.map(({ game }) => game.id));
  const favorited = new Map(favorites.map(({ game, created_at }) => [game.id, created_at]));
  return [
    ...shelf.map((entry) => (favorited.has(entry.game.id) ? { ...entry, favorited_at: favorited.get(entry.game.id) } : entry)),
    ...favorites
      .filter(({ game }) => !shelved.has(game.id))
      .map(({ game, created_at }) => ({ game, status: null, rating: null, liked: false, updated_at: created_at, favorited_at: created_at })),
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
  free: freeOrderLabels.free,
  recent: freeOrderLabels.recent,
  year: 'Lançamento mais recente',
  title: 'Título: A–Z',
  rating: 'Maior nota',
};

export const SHELF_ORDER_HINTS: Partial<Record<ShelfOrder, string>> = {
  free: freeOrderLabels.freeHint,
  recent: freeOrderLabels.recentHint,
};

export function hasFreeOrder(status: GameStatus | null, favorites: boolean): status is GameStatus {
  return status !== null && !favorites;
}

export function shelfOrders(status: GameStatus | null, favorites = false): ShelfOrder[] {
  const all = Object.keys(SHELF_ORDER_LABELS) as ShelfOrder[];
  return hasFreeOrder(status, favorites) ? all : all.filter((order) => order !== 'free');
}

export function shelfOrderOf(status: GameStatus | null, favorites: boolean, saved: string | null | undefined): ShelfOrder {
  const options = shelfOrders(status, favorites);
  return options.find((order) => order === saved) ?? options[0];
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();

export function filterShelf<T extends FilterableShelfEntry>(
  entries: readonly T[],
  filters: ShelfFilters,
  favoriteIds: ReadonlySet<string>,
  placements: ShelfPlacements = NO_PLACEMENTS,
): T[] {
  const text = fold(filters.text);
  const byTitle = (a: T, b: T) => a.game.title.localeCompare(b.game.title, 'pt-BR');
  const added = (entry: T) => (filters.favorites ? (entry.favorited_at ?? entry.updated_at) : entry.updated_at);
  const order = filters.order === 'free' && !hasFreeOrder(filters.status, filters.favorites) ? 'recent' : filters.order;
  const compare: Record<ShelfOrder, (a: T, b: T) => number> = {
    free: freeOrderCompare(placements),
    recent: (a, b) => added(b).localeCompare(added(a)),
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
    .sort(compare[order]);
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

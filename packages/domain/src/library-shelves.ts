import { GAME_STATUS_LABELS, type GameStatus } from './diary';
import { libraryLabels } from './labels';
import { libraryHref } from './sections';
import { NO_PLACEMENTS, type ShelfPlacements } from './free-order';
import { EMPTY_SHELF_FILTERS, filterShelf, shelfOrderOf, type FilterableShelfEntry, type ShelfOrder } from './shelf-filters';

export type LibraryShelfId = GameStatus | 'favorites';
export type LibraryList = LibraryShelfId | 'all';

export const LIBRARY_SHELVES: readonly LibraryShelfId[] = ['playing', 'want', 'paused', 'abandoned', 'favorites', 'finished', 'completed'];

export const LIBRARY_SHELF_PREVIEW = 20;

const LIST_SLUGS: Record<LibraryList, string> = {
  all: 'todos',
  playing: 'jogando',
  want: 'quero-jogar',
  paused: 'pausados',
  abandoned: 'abandonados',
  favorites: 'favoritos',
  finished: 'finalizados',
  completed: '100',
};

const LISTS: readonly LibraryList[] = ['all', ...LIBRARY_SHELVES];

export function libraryListHref(list: LibraryList): string {
  return libraryHref('jogos', { lista: LIST_SLUGS[list] });
}

export function libraryListOf(params: { lista?: unknown; status?: unknown; favoritos?: unknown }): LibraryList | null {
  const named = LISTS.find((list) => LIST_SLUGS[list] === params.lista);
  if (named) return named;
  if (params.favoritos === '1') return 'favorites';
  return LIBRARY_SHELVES.find((shelf) => shelf !== 'favorites' && shelf === params.status) ?? null;
}

export function libraryListTitle(list: LibraryList): string {
  if (list === 'all') return libraryLabels.all;
  return list === 'favorites' ? libraryLabels.favorites : GAME_STATUS_LABELS[list];
}

export function libraryListCountLabel(list: LibraryList, count: number): string {
  return `${libraryListTitle(list)} · ${count}`;
}

export function libraryListFilters(list: LibraryList): { status: GameStatus | null; favorites: boolean } {
  return { status: list === 'all' || list === 'favorites' ? null : list, favorites: list === 'favorites' };
}

export interface ShelfArrangement {
  order: ShelfOrder;
  placements: ShelfPlacements;
}

export function shelfArrangement(list: LibraryList, saved: string | null | undefined, placements: ShelfPlacements = NO_PLACEMENTS): ShelfArrangement {
  const { status, favorites } = libraryListFilters(list);
  return { order: shelfOrderOf(status, favorites, saved), placements };
}

export function libraryShelves<T extends FilterableShelfEntry>(
  entries: readonly T[],
  favoriteIds: ReadonlySet<string>,
  arrangement: (list: LibraryList) => ShelfArrangement = (list) => shelfArrangement(list, null),
): Array<{ list: LibraryShelfId; entries: T[] }> {
  return LIBRARY_SHELVES.map((list) => {
    const { order, placements } = arrangement(list);
    return { list, entries: filterShelf(entries, { ...EMPTY_SHELF_FILTERS, ...libraryListFilters(list), order }, favoriteIds, placements) };
  }).filter((shelf) => shelf.entries.length > 0);
}

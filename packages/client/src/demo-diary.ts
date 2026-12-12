import { shelfRatings, type DiaryGame, type DiaryPage, type FavoriteEntry, type ShelfEntry } from '@clube-do-jogo/data';
import { compareEntries, sortFavorites, type GameRegistros } from '@clube-do-jogo/domain';

const NOTHING: GameRegistros = { status: null, registros: [] };
const games = new Map<string, { game: DiaryGame | null; state: GameRegistros; at: string }>();
const favorites = new Map<string, FavoriteEntry>();

export function keepDemoRegistros(gameId: string, game: DiaryGame | null, state: GameRegistros) {
  games.set(gameId, { game: game ?? games.get(gameId)?.game ?? null, state, at: new Date().toISOString() });
}

export function demoRegistros(gameId: string): GameRegistros {
  return games.get(gameId)?.state ?? NOTHING;
}

export function demoGame(gameId: string): DiaryGame | null {
  return games.get(gameId)?.game ?? null;
}

export function demoShelves(): ShelfEntry[] {
  return [...games.values()]
    .flatMap(({ game, state, at }) => (game && state.status ? [{ game, status: state.status, updated_at: at, ...shelfRatings(state.registros) }] : []))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function demoDiary(): DiaryPage {
  const entries = [...games.values()].flatMap(({ game, state }) => (game ? state.registros.map((registro) => ({ ...registro, game })) : []));
  return { entries: entries.sort(compareEntries), hasMore: false };
}

export function demoFavoriteEntries(): FavoriteEntry[] {
  return sortFavorites([...favorites.values()]);
}

export function isDemoFavorite(gameId: string): boolean {
  return favorites.has(gameId);
}

export function demoFavorite(gameId: string): FavoriteEntry | undefined {
  return favorites.get(gameId);
}

export function keepDemoFavorites(entries: readonly FavoriteEntry[]) {
  favorites.clear();
  for (const entry of entries) favorites.set(entry.game.id, entry);
}

export function forgetDemoDiary() {
  games.clear();
  favorites.clear();
}

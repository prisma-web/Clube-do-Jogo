import { compareEntries, type GameRegistros } from "@clube-do-jogo/domain";
import { shelfRatings, type DiaryGame, type DiaryPage, type ShelfEntry } from "@clube-do-jogo/data";

const games = new Map<string, { game: DiaryGame; state: GameRegistros; at: string }>();

export function keepDemoRegistros(game: DiaryGame, state: GameRegistros) {
  games.set(game.id, { game, state, at: new Date().toISOString() });
}

export function demoRegistros(gameId: string): GameRegistros {
  return games.get(gameId)?.state ?? { status: null, registros: [] };
}

export function demoShelves(): ShelfEntry[] {
  return [...games.values()]
    .flatMap(({ game, state, at }) => (state.status ? [{ game, status: state.status, updated_at: at, ...shelfRatings(state.registros) }] : []))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function demoDiary(): DiaryPage {
  const entries = [...games.values()].flatMap(({ game, state }) => state.registros.map((registro) => ({ ...registro, game })));
  return { entries: entries.sort(compareEntries), hasMore: false };
}

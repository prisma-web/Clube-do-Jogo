import { GAME_STATUSES, shelvesByStatus, type GameStatus } from '@clube-do-jogo/domain';

export type LibrarySection = 'all' | GameStatus | 'favorites';

export const LIBRARY_SECTIONS: readonly LibrarySection[] = ['all', ...GAME_STATUSES, 'favorites'];

export function librarySections<T extends { game: { id: string }; status: GameStatus | null }>(
  entries: readonly T[],
  favoriteIds: ReadonlySet<string>,
): Record<LibrarySection, readonly T[]> {
  return { ...shelvesByStatus(entries), all: entries, favorites: entries.filter(({ game }) => favoriteIds.has(game.id)) };
}

export function chipScrollOffset(chip: { x: number; width: number }, barWidth: number): number {
  return Math.max(0, chip.x + chip.width / 2 - barWidth / 2);
}

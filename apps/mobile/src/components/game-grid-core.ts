export type GameView = 'grid' | 'list';

export const PHONE_MAX_WIDTH = 640;
const WIDE_CARD = 200;

export function gameColumns(width: number): number {
  return width < PHONE_MAX_WIDTH ? 2 : Math.max(3, Math.floor(width / WIDE_CARD));
}

export function gameCardWidth(width: number, gap: number): number {
  const columns = gameColumns(width);
  return Math.floor((width - gap * (columns - 1)) / columns);
}

export function parseGameView(stored: string): GameView {
  return JSON.parse(stored) === 'list' ? 'list' : 'grid';
}

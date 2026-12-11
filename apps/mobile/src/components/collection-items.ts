import type { GameCardExtras } from './GameCard';
import type { RegistroGame } from './registro-store';

export type GameView = 'grid' | 'list';

export interface GameEntry extends GameCardExtras {
  game: RegistroGame;
  listKey?: string;
}

export type CollectionItem = { type: 'grid'; key: string; entries: readonly GameEntry[] } | { type: 'row'; key: string; entry: GameEntry; first: boolean; last: boolean };

const entryKey = (entry: GameEntry) => entry.listKey ?? entry.game.id;

export function collectionItems(entries: readonly GameEntry[], view: GameView): CollectionItem[] {
  if (view === 'list') return entries.map((entry, index) => ({ type: 'row', key: entryKey(entry), entry, first: index === 0, last: index === entries.length - 1 }));
  const rows: CollectionItem[] = [];
  for (let i = 0; i < entries.length; i += 2) {
    const pair = entries.slice(i, i + 2);
    rows.push({ type: 'grid', key: entryKey(pair[0]), entries: pair });
  }
  return rows;
}

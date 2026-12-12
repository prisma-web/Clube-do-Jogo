import type { RegistroGame } from './registro-store';

function sameGame(a: RegistroGame, b: RegistroGame) {
  return a === b || (a.id === b.id && a.title === b.title && a.image_url === b.image_url && a.release_year === b.release_year && a.platforms?.join('|') === b.platforms?.join('|'));
}

export function sameCardProps<P extends { game: RegistroGame }>(before: P, after: P): boolean {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof P>;
  for (const key of keys) {
    if (key === 'game' ? !sameGame(before.game, after.game) : !Object.is(before[key], after[key])) return false;
  }
  return true;
}

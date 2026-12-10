import type { UserPlatform } from './types';

export const CONSOLES_SHOWN = 5;

export const consoleLabels = {
  showLess: 'Ver menos',
  showLessA11y: 'Mostrar menos consoles',
  orderTitle: 'Ordem no perfil',
  orderHint: 'Arraste para escolher a ordem em que eles aparecem no seu perfil.',
  allTitle: 'Todos os consoles',
  reorderFailed: 'Não foi possível salvar a ordem dos consoles.',
} as const;

export type ConsoleTilesToggle = { kind: 'more'; rest: number } | { kind: 'less' } | null;

export function consoleTiles(total: number, open: boolean, limit = CONSOLES_SHOWN): { count: number; toggle: ConsoleTilesToggle } {
  const rest = total - limit;
  if (rest <= 1) return { count: total, toggle: null };
  return open ? { count: total, toggle: { kind: 'less' } } : { count: limit, toggle: { kind: 'more', rest } };
}

function rank(platform: UserPlatform) {
  return platform.position ?? Number.POSITIVE_INFINITY;
}

export function sortUserPlatforms<T extends UserPlatform>(platforms: readonly T[]): T[] {
  return [...platforms].sort((left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name, 'pt-BR'));
}

export function orderUserPlatforms<T extends UserPlatform>(platforms: readonly T[], order: readonly number[]): T[] {
  const byId = new Map(platforms.map(platform => [platform.igdb_platform_id, platform]));
  const placed = order.flatMap(id => byId.get(id) ?? []).map((platform, index) => ({ ...platform, position: index + 1 }));
  const listed = new Set(placed.map(platform => platform.igdb_platform_id));
  const rest = sortUserPlatforms(platforms.filter(platform => !listed.has(platform.igdb_platform_id)).map(platform => ({ ...platform, position: null })));
  return [...placed, ...rest];
}

export function withUserPlatform<T extends UserPlatform>(platforms: readonly T[], platform: T): T[] {
  return sortUserPlatforms([...platforms.filter(item => item.igdb_platform_id !== platform.igdb_platform_id), { ...platform, position: null }]);
}

export function withoutUserPlatform<T extends UserPlatform>(platforms: readonly T[], igdbPlatformId: number): T[] {
  return platforms.filter(item => item.igdb_platform_id !== igdbPlatformId);
}

import { dayKey, shiftDay } from './dates';
import { secretVotingLabels } from './labels';
import { compareRankingItems } from './ranking';
import { normalizeSearch } from './search';
import type { RankingItem } from './types';

export type RankingView = 'ranking' | 'recent';

export interface RankingGroup {
  key: string;
  label: string;
  placement: number | null;
  points: number | null;
  items: RankingItem[];
}

export function friendlyRankingDay(value: string, now: Date = new Date()): string {
  const day = dayKey(value);
  const today = dayKey(now);
  if (day === today) return 'Hoje';
  if (day === shiftDay(today, -1)) return 'Ontem';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'long',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  }).format(new Date(`${day}T00:00:00Z`));
}

export function filterRankingBySearch(items: readonly RankingItem[], query: string): RankingItem[] {
  const search = normalizeSearch(query);
  if (!search) return [...items];
  return items.filter(({ game }) =>
    [game.title, ...(game.genres || []), ...(game.platforms || [])].some(value => normalizeSearch(value).includes(search)));
}

export function rankingPlacements(items: readonly RankingItem[]): Map<string, number> {
  const scores = [...new Set(items.map(item => item.totalPoints))].sort((a, b) => b - a);
  return new Map(items.map(item => [item.game.id, scores.indexOf(item.totalPoints) + 1]));
}

export function startsPlacement(rows: ReadonlyArray<{ rank: number }>, index: number): boolean {
  return rows[index].rank !== rows[index - 1]?.rank;
}

function groupBy(items: readonly RankingItem[], keyOf: (item: RankingItem) => string): Array<[string, RankingItem[]]> {
  const groups = new Map<string, RankingItem[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  return [...groups];
}

export function groupRankingByPlacement(
  items: readonly RankingItem[],
  placements: ReadonlyMap<string, number> = rankingPlacements(items),
): RankingGroup[] {
  return groupBy([...items].sort(compareRankingItems), item => String(placements.get(item.game.id))).map(([key, tied]) => ({
    key,
    label: `${key}º`,
    placement: Number(key),
    points: tied[0].totalPoints,
    items: tied,
  }));
}

export function groupRankingByDay(items: readonly RankingItem[], now: Date = new Date()): RankingGroup[] {
  const newest = [...items].sort((a, b) => b.addedAt.localeCompare(a.addedAt) || compareRankingItems(a, b));
  return groupBy(newest, item => dayKey(item.addedAt)).map(([key, added]) => ({
    key,
    label: friendlyRankingDay(added[0].addedAt, now),
    placement: null,
    points: null,
    items: added,
  }));
}

export function groupRankingAlphabetically(items: readonly RankingItem[]): RankingGroup[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => a.game.title.localeCompare(b.game.title, 'pt-BR', { sensitivity: 'base' }) || a.game.id.localeCompare(b.game.id));
  return [{ key: 'alphabetical', label: secretVotingLabels.listTitle, placement: null, points: null, items: sorted }];
}

export function rankingGroups(
  ranking: readonly RankingItem[],
  view: RankingView,
  search = '',
  options: { secret?: boolean } = {},
): RankingGroup[] {
  const found = filterRankingBySearch(ranking, search);
  if (view === 'recent') return groupRankingByDay(found);
  return options.secret ? groupRankingAlphabetically(found) : groupRankingByPlacement(found, rankingPlacements(ranking));
}

export function takeRankingGroups(groups: readonly RankingGroup[], minimumGames: number): RankingGroup[] {
  let games = 0;
  return groups.filter(group => {
    const visible = games < minimumGames;
    games += group.items.length;
    return visible;
  });
}

export function rankingPointsUnit(points: number): string {
  return Math.abs(points) === 1 ? 'ponto' : 'pontos';
}

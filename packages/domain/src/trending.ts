import { daysBetween } from './dates';

export const TRENDING = {
  windowDays: 30,
  halfLifeDays: 7,
  minPeople: 3,
  fillMinPeople: 2,
  size: 40,
  releaseWindowDays: 120,
  releaseHalfLifeDays: 21,
  releaseWeight: 1,
} as const;

export interface TrendingSignal {
  game_id: string;
  score: number;
  people: number;
}

export interface TrendingRelease {
  id: string;
  release_date?: string | null;
}

export interface TrendingEntry {
  game_id: string;
  people: number | null;
}

export function releaseScore(releaseDate: string | null | undefined, today: string): number {
  if (!releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) return 0;
  const age = daysBetween(releaseDate, today);
  if (age < 0 || age > TRENDING.releaseWindowDays) return 0;
  return TRENDING.releaseWeight * 0.5 ** (age / TRENDING.releaseHalfLifeDays);
}

export function rankTrending(signals: readonly TrendingSignal[], releases: readonly TrendingRelease[], today: string): TrendingEntry[] {
  const byScore = (a: { score: number; game_id: string }, b: { score: number; game_id: string }) =>
    b.score - a.score || a.game_id.localeCompare(b.game_id);
  const usable = signals.filter(({ score }) => Number.isFinite(score) && score > 0);
  const community = usable.filter(({ people }) => people >= TRENDING.minPeople).sort(byScore);
  const filler = new Map<string, number>();
  for (const { game_id, score, people } of usable) if (people >= TRENDING.fillMinPeople && people < TRENDING.minPeople) filler.set(game_id, score);
  for (const { id, release_date } of releases) {
    const score = releaseScore(release_date, today);
    if (score > 0) filler.set(id, (filler.get(id) ?? 0) + score);
  }
  const entries: TrendingEntry[] = community.map(({ game_id, people }) => ({ game_id, people }));
  const taken = new Set(entries.map(({ game_id }) => game_id));
  const rest = [...filler].map(([game_id, score]) => ({ game_id, score })).filter(({ game_id }) => !taken.has(game_id)).sort(byScore);
  for (const { game_id } of rest) entries.push({ game_id, people: null });
  return entries.slice(0, TRENDING.size);
}

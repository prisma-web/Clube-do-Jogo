export const TRENDING = {
  windowDays: 30,
  halfLifeDays: 7,
  minPeople: 3,
  minAccountDays: 7,
  size: 40,
} as const;

export interface TrendingSignal {
  game_id: string;
  score: number;
  people: number;
}

export interface TrendingEntry {
  game_id: string;
  people: number;
}

export function rankTrending(signals: readonly TrendingSignal[]): TrendingEntry[] {
  return signals
    .filter(({ score, people }) => Number.isFinite(score) && score > 0 && people >= TRENDING.minPeople)
    .sort((a, b) => b.score - a.score || a.game_id.localeCompare(b.game_id))
    .slice(0, TRENDING.size)
    .map(({ game_id, people }) => ({ game_id, people }));
}

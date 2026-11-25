import type { RankingItem } from "./types";

const CARD_LIMIT = 8;

export function pendingGames(items: readonly RankingItem[], reviewedGameIds: Iterable<string>) {
  const reviewed = new Set(reviewedGameIds);
  return [...items]
    .filter((item) => !item.votedByMe && !reviewed.has(item.game.id))
    .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
    .slice(0, CARD_LIMIT);
}

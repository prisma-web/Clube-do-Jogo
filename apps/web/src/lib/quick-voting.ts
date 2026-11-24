import type { RankingItem } from "./types";

const CARD_LIMIT = 8;

/**
 * The quick deck's cards: the newest games the member has not answered, without the ones
 * answered or set aside in this visit (`reviewedGameIds`), filtered before the card limit so an
 * answered game makes room for an older one.
 */
export function pendingGames(items: readonly RankingItem[], reviewedGameIds: Iterable<string>) {
  const reviewed = new Set(reviewedGameIds);
  return [...items]
    .filter((item) => !item.votedByMe && !reviewed.has(item.game.id))
    .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
    .slice(0, CARD_LIMIT);
}

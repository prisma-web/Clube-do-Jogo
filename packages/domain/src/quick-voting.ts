import type { RankingItem } from './types';
import { pendingVotingItems } from './voting-progress';

type DeckItem = Pick<RankingItem, 'votedByMe' | 'addedAt' | 'game'>;

export interface QuickVotingSession {
  readonly key: string;
  readonly reviewed: ReadonlySet<string>;
  readonly voted: ReadonlySet<string>;
  readonly saved: ReadonlySet<string>;
}

const votedIds = (items: readonly DeckItem[]) => items.filter(item => item.votedByMe).map(item => item.game.id);

const without = (ids: ReadonlySet<string>, id: string) => {
  if (!ids.has(id)) return ids;
  const next = new Set(ids);
  next.delete(id);
  return next;
};

export function quickVotingSession(key: string): QuickVotingSession {
  return { key, reviewed: new Set(), voted: new Set(), saved: new Set() };
}

export function sessionForKey(session: QuickVotingSession, key: string): QuickVotingSession {
  return session.key === key ? session : quickVotingSession(key);
}

export function recordServerVotes(session: QuickVotingSession, items: readonly DeckItem[]): QuickVotingSession {
  const fresh = votedIds(items).filter(id => !session.voted.has(id));
  return fresh.length ? { ...session, voted: new Set([...session.voted, ...fresh]) } : session;
}

export function restartQuickVoting(session: QuickVotingSession, items: readonly DeckItem[]): QuickVotingSession {
  return { key: session.key, reviewed: new Set(), voted: new Set(votedIds(items)), saved: session.saved };
}

export function answerQuickVotingGame(
  session: QuickVotingSession,
  gameId: string,
  { saved }: { saved: boolean },
): QuickVotingSession {
  return {
    ...session,
    reviewed: new Set([...session.reviewed, gameId]),
    saved: saved ? new Set([...session.saved, gameId]) : session.saved,
  };
}

export function undoQuickVotingAnswer(
  session: QuickVotingSession,
  gameId: string,
  { keepReviewed = false }: { keepReviewed?: boolean } = {},
): QuickVotingSession {
  return {
    ...session,
    reviewed: keepReviewed ? session.reviewed : without(session.reviewed, gameId),
    saved: without(session.saved, gameId),
  };
}

export function quickVotingCards<T extends DeckItem>(session: QuickVotingSession, items: readonly T[], limit = 8): T[] {
  return pendingVotingItems(items, [...session.reviewed, ...session.voted, ...session.saved], limit);
}

export function quickVotingPosition(session: QuickVotingSession, remaining: number): { position: number; total: number } {
  return { position: session.reviewed.size + 1, total: session.reviewed.size + remaining };
}

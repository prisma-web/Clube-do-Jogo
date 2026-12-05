import type { RankingItem, VoteChoice } from './types';
import { pendingVotingItems } from './voting-progress';

type DeckItem = Pick<RankingItem, 'votedByMe' | 'addedAt' | 'game'> & Partial<Pick<RankingItem, 'myChoice'>>;

export interface QuickVotingSession {
  readonly key: string;
  readonly reviewed: ReadonlySet<string>;
  readonly voted: ReadonlySet<string>;
  readonly saved: ReadonlySet<string>;
  readonly wouldPlay: ReadonlySet<string>;
}

const votedIds = (items: readonly DeckItem[]) => items.filter(item => item.votedByMe).map(item => item.game.id);

const without = (ids: ReadonlySet<string>, drop: (id: string) => boolean) => {
  const next = new Set([...ids].filter(id => !drop(id)));
  return next.size === ids.size ? ids : next;
};

export function quickVotingSession(key: string): QuickVotingSession {
  return { key, reviewed: new Set(), voted: new Set(), saved: new Set(), wouldPlay: new Set() };
}

export function sessionForKey(session: QuickVotingSession, key: string): QuickVotingSession {
  return session.key === key ? session : quickVotingSession(key);
}

export function recordServerVotes(session: QuickVotingSession, items: readonly DeckItem[]): QuickVotingSession {
  const confirmed = new Set(votedIds(items));
  const confirmedWouldPlay = new Set(items.filter(item => item.myChoice === 'would_play').map(item => item.game.id));
  const fresh = [...confirmed].filter(id => !session.voted.has(id));
  const saved = without(session.saved, id => confirmed.has(id));
  const wouldPlay = without(session.wouldPlay, id => confirmedWouldPlay.has(id));
  if (!fresh.length && saved === session.saved && wouldPlay === session.wouldPlay) return session;
  return { ...session, voted: fresh.length ? new Set([...session.voted, ...fresh]) : session.voted, saved, wouldPlay };
}

export function restartQuickVoting(session: QuickVotingSession, items: readonly DeckItem[]): QuickVotingSession {
  return { ...session, reviewed: new Set(), voted: new Set(votedIds(items)) };
}

export function answerQuickVotingGame(
  session: QuickVotingSession,
  gameId: string,
  { saved, choice }: { saved: boolean; choice?: VoteChoice },
): QuickVotingSession {
  return {
    ...session,
    reviewed: new Set([...session.reviewed, gameId]),
    saved: saved ? new Set([...session.saved, gameId]) : session.saved,
    wouldPlay: saved && choice === 'would_play' ? new Set([...session.wouldPlay, gameId]) : session.wouldPlay,
  };
}

export function undoQuickVotingAnswer(
  session: QuickVotingSession,
  gameId: string,
  { keepReviewed = false }: { keepReviewed?: boolean } = {},
): QuickVotingSession {
  return {
    ...session,
    reviewed: keepReviewed ? session.reviewed : without(session.reviewed, id => id === gameId),
    saved: without(session.saved, id => id === gameId),
    wouldPlay: without(session.wouldPlay, id => id === gameId),
  };
}

export function quickVotingCards<T extends DeckItem>(
  session: QuickVotingSession,
  items: readonly T[],
  { held = null, limit = 8 }: { held?: string | null; limit?: number } = {},
): T[] {
  const cards = pendingVotingItems(items, [...session.reviewed, ...session.voted, ...session.saved], limit);
  const heldItem = held ? items.find(item => item.game.id === held && !item.votedByMe) : undefined;
  return heldItem ? [heldItem, ...cards.filter(item => item !== heldItem)].slice(0, limit) : cards;
}

export function quickVotingPosition(session: QuickVotingSession, remaining: number): { position: number; total: number } {
  return { position: session.reviewed.size + 1, total: session.reviewed.size + remaining };
}

export function quickVotingWouldPlayInFlight(session: QuickVotingSession): number {
  return session.wouldPlay.size;
}

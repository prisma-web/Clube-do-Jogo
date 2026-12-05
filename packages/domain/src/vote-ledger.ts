import type { RankingItem, VoteChoice } from './types';
import { pendingVotingItems } from './voting-progress';

export interface VoteLedgerEntry {
  readonly inFlight: number;
  readonly saved: VoteChoice | null;
}

export type VoteLedger = ReadonlyMap<string, VoteLedgerEntry>;

export const emptyVoteLedger: VoteLedger = new Map();

const idle: VoteLedgerEntry = { inFlight: 0, saved: null };

function withEntry(ledger: VoteLedger, gameId: string, entry: VoteLedgerEntry): VoteLedger {
  const next = new Map(ledger);
  if (entry.inFlight === 0 && entry.saved === null) next.delete(gameId);
  else next.set(gameId, entry);
  return next;
}

export function voteStarted(ledger: VoteLedger, gameId: string): VoteLedger {
  const entry = ledger.get(gameId) ?? idle;
  return withEntry(ledger, gameId, { ...entry, inFlight: entry.inFlight + 1 });
}

export function voteSaved(ledger: VoteLedger, gameId: string, choice: VoteChoice | null): VoteLedger {
  const entry = ledger.get(gameId) ?? idle;
  return withEntry(ledger, gameId, { inFlight: Math.max(0, entry.inFlight - 1), saved: choice });
}

export function voteFailed(ledger: VoteLedger, gameId: string): VoteLedger {
  const entry = ledger.get(gameId);
  if (!entry) return ledger;
  return withEntry(ledger, gameId, { ...entry, inFlight: Math.max(0, entry.inFlight - 1) });
}

export function voteLedgerExcludes(ledger: VoteLedger, gameId: string): boolean {
  const entry = ledger.get(gameId);
  return Boolean(entry && (entry.inFlight > 0 || entry.saved !== null));
}

type DeckItem = Pick<RankingItem, 'votedByMe' | 'addedAt' | 'game'>;

export function quickDeckCards<T extends DeckItem>(
  items: readonly T[],
  ledger: VoteLedger,
  { reviewed = [], held = null, limit = 8 }: { reviewed?: Iterable<string>; held?: string | null; limit?: number } = {},
): T[] {
  const excluded = new Set(reviewed);
  for (const gameId of ledger.keys()) if (voteLedgerExcludes(ledger, gameId)) excluded.add(gameId);
  const pending = pendingVotingItems(items, excluded, limit);
  const heldItem = held === null ? undefined : pending.find(item => item.game.id === held);
  return heldItem ? [heldItem, ...pending.filter(item => item !== heldItem)] : pending;
}

export function ledgerWouldPlayPending(
  ledger: VoteLedger,
  items: readonly { game: { id: string }; myChoice?: VoteChoice | null }[],
): number {
  const confirmed = new Set(items.filter(item => item.myChoice === 'would_play').map(item => item.game.id));
  let pending = 0;
  for (const [gameId, entry] of ledger) if (entry.saved === 'would_play' && !confirmed.has(gameId)) pending++;
  return pending;
}

export function createVoteLedgerStore() {
  const ledgers = new Map<string, VoteLedger>();
  const listeners = new Set<() => void>();
  return {
    get(ballot: string): VoteLedger {
      return ledgers.get(ballot) ?? emptyVoteLedger;
    },
    update(ballot: string, change: (ledger: VoteLedger) => VoteLedger) {
      const current = ledgers.get(ballot) ?? emptyVoteLedger;
      const next = change(current);
      if (next === current) return;
      ledgers.set(ballot, next);
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

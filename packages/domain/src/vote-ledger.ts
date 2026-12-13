import type { RankingItem, VoteChoice } from './types';
import { pendingVotingItems, type VotingProgress } from './voting-progress';

export interface VoteLedgerEntry {
  readonly inFlight: number;
  readonly pending: VoteChoice | null;
  readonly saved: VoteChoice | null;
  readonly savedAt: number;
}

export type VoteLedger = ReadonlyMap<string, VoteLedgerEntry>;

export const emptyVoteLedger: VoteLedger = new Map();

const idle: VoteLedgerEntry = { inFlight: 0, pending: null, saved: null, savedAt: 0 };

function withEntry(ledger: VoteLedger, gameId: string, entry: VoteLedgerEntry): VoteLedger {
  const next = new Map(ledger);
  if (entry.inFlight === 0 && entry.saved === null) next.delete(gameId);
  else next.set(gameId, entry);
  return next;
}

function settled(entry: VoteLedgerEntry): Pick<VoteLedgerEntry, 'inFlight' | 'pending'> {
  const inFlight = Math.max(0, entry.inFlight - 1);
  return { inFlight, pending: inFlight > 0 ? entry.pending : null };
}

export function voteStarted(ledger: VoteLedger, gameId: string, choice: VoteChoice | null): VoteLedger {
  const entry = ledger.get(gameId) ?? idle;
  return withEntry(ledger, gameId, { ...entry, inFlight: entry.inFlight + 1, pending: choice });
}

export function voteSaved(ledger: VoteLedger, gameId: string, choice: VoteChoice | null, savedAt = 0): VoteLedger {
  const entry = ledger.get(gameId) ?? idle;
  return withEntry(ledger, gameId, { ...settled(entry), saved: choice, savedAt });
}

export function voteFailed(ledger: VoteLedger, gameId: string): VoteLedger {
  const entry = ledger.get(gameId);
  if (!entry) return ledger;
  return withEntry(ledger, gameId, { ...entry, ...settled(entry) });
}

export function voteLedgerCovered(ledger: VoteLedger, fetchedAt: number): VoteLedger {
  let next: Map<string, VoteLedgerEntry> | null = null;
  for (const [gameId, entry] of ledger) {
    if (entry.inFlight > 0 || entry.savedAt > fetchedAt) continue;
    next ??= new Map(ledger);
    next.delete(gameId);
  }
  return next ?? ledger;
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

function ledgerChoice(entry: VoteLedgerEntry): VoteChoice | null {
  return entry.inFlight > 0 ? entry.pending : entry.saved;
}

export function ballotProgress(
  items: readonly Pick<RankingItem, 'votedByMe' | 'game'>[],
  ledger: VoteLedger = emptyVoteLedger,
  answered: ReadonlySet<string> = new Set(),
): VotingProgress {
  let voted = 0;
  for (const item of items) {
    const entry = ledger.get(item.game.id);
    if (answered.has(item.game.id) || (entry ? ledgerChoice(entry) !== null : item.votedByMe)) voted++;
  }
  return { total: items.length, voted, pending: items.length - voted };
}

export function quickDeckPosition(progress: VotingProgress): { position: number; total: number } {
  return { position: Math.min(progress.total, progress.voted + 1), total: progress.total };
}

export function wouldPlayUsed(
  items: readonly { game: { id: string }; myChoice?: VoteChoice | null }[],
  ledger: VoteLedger = emptyVoteLedger,
): number {
  let used = 0;
  const listed = new Set<string>();
  for (const item of items) {
    listed.add(item.game.id);
    const entry = ledger.get(item.game.id);
    if ((entry ? ledgerChoice(entry) : item.myChoice) === 'would_play') used++;
  }
  for (const [gameId, entry] of ledger) if (!listed.has(gameId) && ledgerChoice(entry) === 'would_play') used++;
  return used;
}

export function createVoteLedgerStore() {
  const ledgers = new Map<string, VoteLedger>();
  const covered = new Map<string, number>();
  const listeners = new Set<() => void>();
  let clock = 0;
  const update = (ballot: string, change: (ledger: VoteLedger) => VoteLedger) => {
    const current = ledgers.get(ballot) ?? emptyVoteLedger;
    const next = change(current);
    if (next === current) return;
    ledgers.set(ballot, next);
    listeners.forEach(listener => listener());
  };
  return {
    get(ballot: string): VoteLedger {
      return ledgers.get(ballot) ?? emptyVoteLedger;
    },
    update,
    stamp(): number {
      clock += 1;
      return clock;
    },
    async fetched<T>(ballot: string, load: () => PromiseLike<T>): Promise<T> {
      const startedAt = clock;
      const data = await load();
      covered.set(ballot, Math.max(covered.get(ballot) ?? 0, startedAt));
      return data;
    },
    settle(ballot: string) {
      const fetchedAt = covered.get(ballot);
      if (fetchedAt !== undefined) update(ballot, ledger => voteLedgerCovered(ledger, fetchedAt));
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type VoteLedgerStore = ReturnType<typeof createVoteLedgerStore>;

export function voteBallot(clubId: string | null | undefined, userId: string | null | undefined, voteMonth: string): string {
  return `${clubId ?? 'none'}:${userId ?? 'anonymous'}:${voteMonth}`;
}

export async function trackVote<T extends { error: unknown }>(
  store: VoteLedgerStore,
  ballot: string,
  gameId: string,
  choice: VoteChoice | null,
  save: () => PromiseLike<T>,
): Promise<T> {
  store.update(ballot, ledger => voteStarted(ledger, gameId, choice));
  try {
    const result = await save();
    store.update(ballot, ledger => (result.error ? voteFailed(ledger, gameId) : voteSaved(ledger, gameId, choice, store.stamp())));
    return result;
  } catch (error) {
    store.update(ballot, ledger => voteFailed(ledger, gameId));
    throw error;
  }
}

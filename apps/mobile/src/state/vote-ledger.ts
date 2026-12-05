import type { VoteChoice } from '@clube-do-jogo/domain';

export type VoteLedgerEntry = 'saving' | 'saved';
export type VoteLedger = ReadonlyMap<string, VoteLedgerEntry>;

export const emptyVoteLedger: VoteLedger = new Map();

function withEntry(ledger: VoteLedger, gameId: string, entry: VoteLedgerEntry | undefined): VoteLedger {
  if (ledger.get(gameId) === entry) return ledger;
  const next = new Map(ledger);
  if (entry) next.set(gameId, entry);
  else next.delete(gameId);
  return next;
}

export function voteStarted(ledger: VoteLedger, gameId: string, choice: VoteChoice | null): VoteLedger {
  if (!choice || ledger.get(gameId) === 'saved') return ledger;
  return withEntry(ledger, gameId, 'saving');
}

export function voteSaved(ledger: VoteLedger, gameId: string, choice: VoteChoice | null): VoteLedger {
  return withEntry(ledger, gameId, choice ? 'saved' : undefined);
}

export function voteFailed(ledger: VoteLedger, gameId: string, before: VoteLedgerEntry | undefined): VoteLedger {
  return withEntry(ledger, gameId, before);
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

export const voteLedgerStore = createVoteLedgerStore();

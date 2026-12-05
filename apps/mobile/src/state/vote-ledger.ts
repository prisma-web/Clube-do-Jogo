import { emptyVoteLedger, type VoteLedger } from '@clube-do-jogo/domain';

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

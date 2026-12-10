"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  createVoteLedgerStore,
  trackVote as trackInStore,
  type VoteChoice,
  type VoteLedger,
} from "@clube-do-jogo/domain";

export { voteBallot } from "@clube-do-jogo/domain";

const store = createVoteLedgerStore();

export function useVoteLedger(ballot: string): VoteLedger {
  const read = () => store.get(ballot);
  return useSyncExternalStore(store.subscribe, read, read);
}

export function trackVote<T extends { error: unknown }>(
  ballot: string,
  gameId: string,
  choice: VoteChoice | null,
  save: () => PromiseLike<T>,
): Promise<T> {
  return trackInStore(store, ballot, gameId, choice, save);
}

export function fetchedForBallot<T>(ballot: string, load: () => PromiseLike<T>): Promise<T> {
  return store.fetched(ballot, load);
}

export function useSettledVotes(ballot: string, ranking: unknown) {
  useEffect(() => {
    if (ranking) store.settle(ballot);
  }, [ballot, ranking]);
}

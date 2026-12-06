"use client";

import { useSyncExternalStore } from "react";
import {
  createVoteLedgerStore,
  voteFailed,
  voteSaved,
  voteStarted,
  type VoteChoice,
  type VoteLedger,
} from "@clube-do-jogo/domain";

const store = createVoteLedgerStore();

export function voteBallot(clubId: string | null | undefined, userId: string | null | undefined, voteMonth: string) {
  return `${clubId ?? "none"}:${userId ?? "anonymous"}:${voteMonth}`;
}

export function useVoteLedger(ballot: string): VoteLedger {
  const read = () => store.get(ballot);
  return useSyncExternalStore(store.subscribe, read, read);
}

export async function trackVote<T extends { error: unknown }>(
  ballot: string,
  gameId: string,
  choice: VoteChoice | null,
  save: () => PromiseLike<T>,
): Promise<T> {
  store.update(ballot, (ledger) => voteStarted(ledger, gameId, choice));
  try {
    const result = await save();
    store.update(ballot, (ledger) => (result.error ? voteFailed(ledger, gameId) : voteSaved(ledger, gameId, choice)));
    return result;
  } catch (error) {
    store.update(ballot, (ledger) => voteFailed(ledger, gameId));
    throw error;
  }
}

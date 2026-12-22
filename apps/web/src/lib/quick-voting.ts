import { useSyncExternalStore } from "react";
import type { DeckOpening, QuickVotingStore } from "@clube-do-jogo/domain";

export { QUICK_VOTING_PARAM, QUICK_VOTING_START } from "@clube-do-jogo/domain";

const QUICK_VOTING_PREPARE_EVENT = "clube:quick-voting-prepare";

const requestListeners = new Set<(opening: DeckOpening) => void>();
let waitingRequest: DeckOpening | null = null;

export function requestQuickVoting(opening: DeckOpening = "quick") {
  if (requestListeners.size > 0) {
    requestListeners.forEach((listener) => listener(opening));
    return;
  }
  waitingRequest = opening;
  setQuickVotingPreparing(true);
}

export function dropQuickVotingRequest() {
  if (waitingRequest === null) return;
  waitingRequest = null;
  setQuickVotingPreparing(false);
}

export function onQuickVotingRequest(listener: (opening: DeckOpening) => void) {
  requestListeners.add(listener);
  const waiting = waitingRequest;
  waitingRequest = null;
  if (waiting) listener(waiting);
  return () => void requestListeners.delete(listener);
}

let quickVotingOpen = false;

export function setQuickVotingOpen(open: boolean) {
  quickVotingOpen = open;
}

export function isQuickVotingOpen() {
  return quickVotingOpen;
}

export function prepareQuickVoting() {
  window.dispatchEvent(new CustomEvent(QUICK_VOTING_PREPARE_EVENT));
}

export function onQuickVotingPrepare(listener: () => void) {
  window.addEventListener(QUICK_VOTING_PREPARE_EVENT, listener);
  return () => window.removeEventListener(QUICK_VOTING_PREPARE_EVENT, listener);
}

let quickVotingPreparing = false;
const preparingListeners = new Set<() => void>();

export function setQuickVotingPreparing(preparing: boolean) {
  if (quickVotingPreparing === preparing) return;
  quickVotingPreparing = preparing;
  preparingListeners.forEach((listener) => listener());
}

function subscribePreparing(listener: () => void) {
  preparingListeners.add(listener);
  return () => void preparingListeners.delete(listener);
}

export function useQuickVotingPreparing() {
  return useSyncExternalStore(subscribePreparing, () => quickVotingPreparing, () => false);
}

export const sessionQuickVotingStore: QuickVotingStore = {
  read: (key) => window.sessionStorage.getItem(key),
  write: (key, value) => window.sessionStorage.setItem(key, value),
};

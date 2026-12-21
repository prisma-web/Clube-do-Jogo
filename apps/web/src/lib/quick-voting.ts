import { useSyncExternalStore } from "react";
import type { DeckOpening, QuickVotingStore } from "@clube-do-jogo/domain";

export { QUICK_VOTING_PARAM, QUICK_VOTING_START } from "@clube-do-jogo/domain";

const QUICK_VOTING_EVENT = "clube:quick-voting";
const QUICK_VOTING_PREPARE_EVENT = "clube:quick-voting-prepare";

export function requestQuickVoting(opening: DeckOpening = "quick") {
  window.dispatchEvent(new CustomEvent<DeckOpening>(QUICK_VOTING_EVENT, { detail: opening }));
}

export function onQuickVotingRequest(listener: (opening: DeckOpening) => void) {
  const heard = (event: Event) => listener((event as CustomEvent<DeckOpening>).detail);
  window.addEventListener(QUICK_VOTING_EVENT, heard);
  return () => window.removeEventListener(QUICK_VOTING_EVENT, heard);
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

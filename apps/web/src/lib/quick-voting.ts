import { useSyncExternalStore } from "react";
import type { QuickVotingStore } from "@clube-do-jogo/domain";

export const QUICK_VOTING_PARAM = "rapida";
export const QUICK_VOTING_START = "iniciar";

const QUICK_VOTING_EVENT = "clube:quick-voting";
const QUICK_VOTING_PREPARE_EVENT = "clube:quick-voting-prepare";

export function requestQuickVoting() {
  window.dispatchEvent(new CustomEvent(QUICK_VOTING_EVENT));
}

export function onQuickVotingRequest(listener: () => void) {
  window.addEventListener(QUICK_VOTING_EVENT, listener);
  return () => window.removeEventListener(QUICK_VOTING_EVENT, listener);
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

export const localQuickVotingStore: QuickVotingStore = {
  read: (key) => window.localStorage.getItem(key),
  write: (key, value) => window.localStorage.setItem(key, value),
};

export const QUICK_VOTING_PARAM = "rapida";

const QUICK_VOTING_EVENT = "clube:quick-voting";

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

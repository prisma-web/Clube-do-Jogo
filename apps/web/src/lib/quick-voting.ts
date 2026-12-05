const QUICK_VOTING_EVENT = "clube:quick-voting";

export function requestQuickVoting() {
  window.dispatchEvent(new CustomEvent(QUICK_VOTING_EVENT));
}

export function onQuickVotingRequest(listener: () => void) {
  window.addEventListener(QUICK_VOTING_EVENT, listener);
  return () => window.removeEventListener(QUICK_VOTING_EVENT, listener);
}

let requested = false;
let answer: (() => void) | null = null;

function settle() {
  if (!requested || !answer) return;
  requested = false;
  answer();
}

export function openProductUpdate() {
  requested = true;
  settle();
}

export function answerProductUpdateRequests(open: () => void) {
  answer = open;
  queueMicrotask(settle);
  return () => {
    if (answer === open) answer = null;
  };
}

export const linksToProductUpdate = () => new URLSearchParams(window.location.search).has("novidades");

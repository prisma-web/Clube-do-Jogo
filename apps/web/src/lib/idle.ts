const SETTLE_MS = 2_500;

export function whenIdle(run: () => void, settle = SETTLE_MS): () => void {
  let idle = 0;
  const timer = window.setTimeout(() => {
    if (window.requestIdleCallback) idle = window.requestIdleCallback(run, { timeout: settle });
    else run();
  }, settle);
  return () => {
    window.clearTimeout(timer);
    if (idle) window.cancelIdleCallback(idle);
  };
}

import { LAST_RELOAD, RELOAD_GAP_MS } from "@/lib/keep-loading";

const LOST_WAIT_MS = 3_000;
const START_WAIT_MS = 10_000;

export function markAppStarted() {
  document.documentElement.dataset.appStarted = "";
}

function reloadWhenAppNeverStarts(lastReload: string, gap: number, lostWait: number, startWait: number) {
  let lost = false;
  const recover = () => {
    if ("appStarted" in document.documentElement.dataset) return;
    if (!navigator.onLine) return window.addEventListener("online", recover, { once: true });
    try {
      if (Date.now() - Number(sessionStorage.getItem(lastReload)) < gap) return;
      sessionStorage.setItem(lastReload, String(Date.now()));
    } catch {
      return;
    }
    location.reload();
  };
  document.addEventListener("error", (event) => {
    if (event.target instanceof HTMLScriptElement && event.target.src.includes("/_next/static/")) lost = true;
  }, true);
  window.addEventListener("load", () => {
    setTimeout(() => lost && recover(), lostWait);
    setTimeout(recover, startWait);
  }, { once: true });
}

export const scriptRecoveryBootScript = `(${reloadWhenAppNeverStarts})("${LAST_RELOAD}",${RELOAD_GAP_MS},${LOST_WAIT_MS},${START_WAIT_MS})`;

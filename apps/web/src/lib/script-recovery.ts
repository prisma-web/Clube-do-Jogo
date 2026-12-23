import { LAST_RELOAD, RELOAD_GAP_MS } from "@/lib/keep-loading";

const LOST_WAIT_MS = 3_000;
const START_WAIT_MS = 10_000;
const STALL_CHECK_MS = 5_000;
const STALLED_CHECKS = 4;

export function markAppStarted() {
  document.documentElement.dataset.appStarted = "";
}

function reloadWhenAppNeverStarts(lastReload: string, gap: number, lostWait: number, startWait: number, stallCheck: number, stalledChecks: number) {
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
  let arrived = 0;
  let still = 0;
  const stall = setInterval(() => {
    if ("appStarted" in document.documentElement.dataset) return clearInterval(stall);
    const now = document.getElementsByTagName("*").length + performance.getEntriesByType("resource").length;
    still = now === arrived ? still + 1 : 0;
    arrived = now;
    if (still < stalledChecks) return;
    clearInterval(stall);
    fetch("/manifest.webmanifest", { method: "HEAD", cache: "no-store" }).then(recover, () => window.addEventListener("online", recover, { once: true }));
  }, stallCheck);
  window.addEventListener("load", () => {
    clearInterval(stall);
    setTimeout(() => lost && recover(), lostWait);
    setTimeout(recover, startWait);
  }, { once: true });
}

export const scriptRecoveryBootScript = `(${reloadWhenAppNeverStarts})("${LAST_RELOAD}",${RELOAD_GAP_MS},${LOST_WAIT_MS},${START_WAIT_MS},${STALL_CHECK_MS},${STALLED_CHECKS})`;

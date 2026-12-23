import { LAST_RELOAD, RELOAD_GAP_MS } from "@/lib/keep-loading";

const START_WAIT_MS = 3_000;

export function markAppStarted() {
  document.documentElement.dataset.appStarted = "";
}

function reloadWhenScriptsAreLost(lastReload: string, gap: number, wait: number) {
  let lost = false;
  const recover = () => {
    if (!lost || "appStarted" in document.documentElement.dataset) return;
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
  window.addEventListener("load", () => setTimeout(recover, wait), { once: true });
}

export const scriptRecoveryBootScript = `(${reloadWhenScriptsAreLost})("${LAST_RELOAD}",${RELOAD_GAP_MS},${START_WAIT_MS})`;

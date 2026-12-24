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
    if ([...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((field) => field.value !== field.defaultValue)) return void setTimeout(recover, stallCheck);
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
  const missing = (url: string) =>
    url === location.href ? document.readyState === "loading" : performance.getEntriesByName(url).every((entry) => (entry as PerformanceResourceTiming).initiatorType === "fetch");
  let arrived = 0;
  let still = 0;
  let comparing = false;
  const stall = setInterval(() => {
    if ("appStarted" in document.documentElement.dataset) return clearInterval(stall);
    const now = document.getElementsByTagName("*").length + performance.getEntriesByType("resource").length;
    still = now === arrived ? still + 1 : 0;
    arrived = now;
    if (still < stalledChecks || comparing) return;
    const scripts = [...document.scripts].filter((script) => script.src.includes("/_next/static/") && !script.noModule).map((script) => script.src);
    const stuck = [location.href, ...scripts].find(missing);
    if (!stuck) return;
    comparing = true;
    fetch(stuck, { cache: "reload", priority: "low" })
      .then((copy) => (copy.ok ? copy.arrayBuffer() : Promise.reject()))
      .then(() => new Promise((resolve) => setTimeout(resolve, stallCheck)))
      .then(() => {
        if (!missing(stuck)) return;
        clearInterval(stall);
        recover();
      })
      .catch(() => {})
      .finally(() => {
        comparing = false;
        still = 0;
      });
  }, stallCheck);
  window.addEventListener("load", () => {
    clearInterval(stall);
    setTimeout(() => lost && recover(), lostWait);
    setTimeout(recover, startWait);
  }, { once: true });
}

export const scriptRecoveryBootScript = `(${reloadWhenAppNeverStarts})("${LAST_RELOAD}",${RELOAD_GAP_MS},${LOST_WAIT_MS},${START_WAIT_MS},${STALL_CHECK_MS},${STALLED_CHECKS})`;

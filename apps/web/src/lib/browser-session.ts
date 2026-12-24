import type { BrowserSessionStore } from "@clube-do-jogo/data";

const OPENED = "clube-do-jogo:cf-session";
const LEFT = "clube-do-jogo:cf-sign-out-pending";
const LOCK_WAIT_MS = 6_000;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const webBrowserSession: BrowserSessionStore = {
  opened: () => read(OPENED),
  left: () => read(LEFT),
  open(sessionId) {
    write(OPENED, sessionId);
    write(LEFT, null);
  },
  leave: () => write(LEFT, read(OPENED) ?? ""),
  ended: () => void write(LEFT, null),
  async exclusive(run) {
    if (!navigator.locks) return run();
    let started = false;
    try {
      return await navigator.locks.request(LEFT, { signal: AbortSignal.timeout(LOCK_WAIT_MS) }, () => {
        started = true;
        return run();
      });
    } catch (error) {
      if (started) throw error;
      return run();
    }
  },
};

import type { PendingSignOutStore } from "@clube-do-jogo/data";

const KEY = "clube-do-jogo:cf-sign-out-pending";
const LOCK_WAIT_MS = 6_000;

export const webPendingSignOut: PendingSignOutStore = {
  get() {
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(sessionId) {
    try {
      if (sessionId === null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, sessionId);
      return true;
    } catch {
      return false;
    }
  },
  async exclusive(run) {
    if (!navigator.locks) return run();
    let started = false;
    try {
      return await navigator.locks.request(KEY, { signal: AbortSignal.timeout(LOCK_WAIT_MS) }, () => {
        started = true;
        return run();
      });
    } catch (error) {
      if (started) throw error;
      return run();
    }
  },
};

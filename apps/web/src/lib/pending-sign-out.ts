import type { PendingSignOutStore } from "@clube-do-jogo/data";

const KEY = "clube-do-jogo:cf-sign-out-pending";

export const webPendingSignOut: PendingSignOutStore = {
  get() {
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(renewalCode) {
    try {
      if (renewalCode === null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, renewalCode);
    } catch {
      return;
    }
  },
};

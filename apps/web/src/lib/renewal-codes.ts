import type { RenewalCodeStore } from "@clube-do-jogo/data";

const KEY = "clube-do-jogo:cf-renewal-code";

export const webRenewalCodes: RenewalCodeStore = {
  create: () => crypto.randomUUID(),
  async update(change) {
    const write = async () => {
      const stored = window.localStorage.getItem(KEY);
      const next = change(stored);
      if (next !== stored) window.localStorage.setItem(KEY, next);
    };
    if (navigator.locks) await navigator.locks.request(KEY, write);
    else await write();
  },
};

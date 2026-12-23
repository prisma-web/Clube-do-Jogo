import type { RenewalCodeStore } from "@clube-do-jogo/data";

const KEY = "clube-do-jogo:cf-renewal-code";

function savedCode(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const webRenewalCodes: RenewalCodeStore = {
  create: () => crypto.randomUUID(),
  async update(change) {
    const write = async () => {
      const stored = savedCode();
      const next = change(stored);
      if (next !== null && next !== stored) window.localStorage.setItem(KEY, next);
    };
    if (navigator.locks) await navigator.locks.request(KEY, write);
    else await write();
  },
};

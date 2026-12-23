import { PERSISTED_CACHE } from "@clube-do-jogo/client";

type Saved<T> = { savedAt: number; accountId: string; value: T };

export function readAccountCache<T>(key: string, now = Date.now()): Omit<Saved<T>, "savedAt"> | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null") as Partial<Saved<T>> | null;
    if (!saved || typeof saved.accountId !== "string" || saved.value === undefined) return null;
    if (typeof saved.savedAt !== "number" || now - saved.savedAt > PERSISTED_CACHE.maxAge) return null;
    return { accountId: saved.accountId, value: saved.value };
  } catch {
    return null;
  }
}

export function writeAccountCache<T>(key: string, accountId: string, value: T, now = Date.now()): void {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: now, accountId, value } satisfies Saved<T>));
  } catch {
  }
}

export function clearAccountCache(prefix: string): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) if (key?.startsWith(prefix)) localStorage.removeItem(key);
  } catch {
  }
}

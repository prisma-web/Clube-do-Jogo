import type { QueryClient } from "@tanstack/react-query";
import { clearQueryCache } from "@/hooks/use-stale-query";
import { createQueryClient, persistedCacheKey, persistQueries, type CacheStorage, type ClientSession } from "@clube-do-jogo/client";

const PERSISTED_PREFIX = persistedCacheKey("");
const LEGACY_PREFIX = "clube-do-jogo:swr:";
const buster = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "local";

let browserClient: QueryClient | undefined;
let persistence: { stop: () => void } | null = null;

export function webQueryClient(): QueryClient {
  if (typeof window === "undefined") return createQueryClient();
  return (browserClient ??= createQueryClient());
}

export const sessionCache: CacheStorage = {
  getItem: (key) => {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    window.sessionStorage.setItem(key, value);
  },
  removeItem: (key) => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
    }
  },
};

function removeStored(prefixes: readonly string[]) {
  try {
    for (let index = window.sessionStorage.length - 1; index >= 0; index--) {
      const key = window.sessionStorage.key(index);
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) window.sessionStorage.removeItem(key);
    }
  } catch {
  }
}

export function startQueryPersistence(
  queryClient: QueryClient,
  scope: Pick<ClientSession, "sessionEpoch" | "userId" | "isDemo">,
): () => void {
  removeStored([LEGACY_PREFIX]);
  const started = persistQueries({ queryClient, storage: sessionCache, scope, buster });
  persistence = started;
  return () => {
    started.stop();
    if (persistence === started) persistence = null;
  };
}

export function dropQueries(queryClient: QueryClient) {
  persistence?.stop();
  persistence = null;
  void queryClient.cancelQueries();
  queryClient.clear();
  clearQueryCache();
  removeStored([PERSISTED_PREFIX, LEGACY_PREFIX]);
}

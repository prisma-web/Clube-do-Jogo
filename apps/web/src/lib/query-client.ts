import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { createQueryCacheKeeper, createQueryClient, type CacheStorage, type ClientSession, type QueryCacheKeeper } from "@clube-do-jogo/client";

const LEGACY_PREFIX = "clube-do-jogo:swr:";
const buster = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "local";

let browserClient: QueryClient | undefined;
let keeper: QueryCacheKeeper | undefined;

export function webQueryClient(): QueryClient {
  if (typeof window === "undefined") return createQueryClient();
  return (browserClient ??= createQueryClient(() => waitingForSession));
}

let waitingForSession = false;
let stopWatchingNetwork: (() => void) | undefined;

const followNetwork = () => onlineManager.setOnline(navigator.onLine !== false && !waitingForSession);

export function holdQueries(held: boolean) {
  if (waitingForSession === held) return;
  waitingForSession = held;
  stopWatchingNetwork?.();
  stopWatchingNetwork = held ? onlineManager.subscribe(() => onlineManager.isOnline() && followNetwork()) : undefined;
  followNetwork();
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
  keys: () => {
    try {
      return Array.from({ length: window.sessionStorage.length }, (_, index) => window.sessionStorage.key(index)).filter(
        (key): key is string => key !== null,
      );
    } catch {
      return [];
    }
  },
};

function keeperOf(queryClient: QueryClient): QueryCacheKeeper {
  return (keeper ??= createQueryCacheKeeper({ queryClient, storage: sessionCache, buster }));
}

function forgetLegacy() {
  for (const key of sessionCache.keys()) if (key.startsWith(LEGACY_PREFIX)) sessionCache.removeItem(key);
}

export function startQueryPersistence(
  queryClient: QueryClient,
  scope: Pick<ClientSession, "sessionEpoch" | "userId" | "isDemo">,
): () => void {
  forgetLegacy();
  const started = keeperOf(queryClient).start(scope);
  const flushWhenHidden = () => {
    if (document.visibilityState === "hidden") started.flush();
  };
  document.addEventListener("visibilitychange", flushWhenHidden);
  window.addEventListener("pagehide", started.flush);
  return () => {
    document.removeEventListener("visibilitychange", flushWhenHidden);
    window.removeEventListener("pagehide", started.flush);
    started.stop();
  };
}

export function dropQueries(queryClient: QueryClient) {
  const current = keeperOf(queryClient);
  current.drop();
  current.forget();
  forgetLegacy();
}

"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { matchesKeyPrefix } from "@clube-do-jogo/data";
import { useClub } from "@/components/club-provider";

type CacheEntry = { data: unknown; updatedAt: number };
export type QueryStatus = "loading" | "empty" | "error" | "ready";
type Request = { promise: Promise<unknown>; seq: number; version: number };

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Request>();
const versions = new Map<string, number>();
const latestRequest = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();
const PERSIST_PREFIX = "clube-do-jogo:swr:";
const persisted = new Set<string>();
const mergers = new Map<string, (fresh: unknown, current: unknown) => unknown>();

function readPersisted(key: string): CacheEntry | undefined {
  try {
    const raw = sessionStorage.getItem(PERSIST_PREFIX + key);
    return raw ? (JSON.parse(raw) as CacheEntry) : undefined;
  } catch {
    return undefined;
  }
}

function writePersisted(key: string, entry: CacheEntry) {
  try {
    sessionStorage.setItem(PERSIST_PREFIX + key, JSON.stringify(entry));
  } catch {
  }
}
let requestSeq = 0;
let generation = 0;

function emit(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

function storeCache(key: string, data: unknown) {
  cache.delete(key);
  const entry = { data, updatedAt: Date.now() };
  cache.set(key, entry);
  if (persisted.has(key)) writePersisted(key, entry);
  for (const oldest of cache.keys()) {
    if (cache.size <= 200) break;
    if (!listeners.get(oldest)?.size) cache.delete(oldest);
  }
  emit(key);
}

export function queryKey(
  accountId: string | null | undefined,
  clubId: string | null | undefined,
  rawKey: string,
) {
  return `${accountId || "anonymous"}:${clubId || "personal"}:${rawKey}`;
}

export function invalidateStaleQueries(rawKeyPrefix: string) {
  for (const [key, entry] of cache) {
    if (matchesKeyPrefix(key, rawKeyPrefix)) cache.set(key, { ...entry, updatedAt: 0 });
  }
}

export function clearQueryCache() {
  generation++;
  const keys = Array.from(cache.keys());
  cache.clear();
  inflight.clear();
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const storageKey = sessionStorage.key(index);
      if (storageKey?.startsWith(PERSIST_PREFIX)) sessionStorage.removeItem(storageKey);
    }
  } catch {
  }
  versions.clear();
  latestRequest.clear();
  keys.forEach(emit);
}

export function getQueryData<T>(key: string): T | undefined {
  return cache.get(key)?.data as T | undefined;
}

export function setQueryData<T>(
  key: string,
  next: T | ((current: T | undefined) => T),
) {
  const current = cache.get(key)?.data as T | undefined;
  const value =
    typeof next === "function"
      ? (next as (current: T | undefined) => T)(current)
      : next;
  versions.set(key, (versions.get(key) || 0) + 1);
  storeCache(key, value);
}

function startRequest(key: string, fetcher: () => Promise<unknown>) {
  const request: Request = {
    promise: fetcher(),
    seq: ++requestSeq,
    version: versions.get(key) || 0,
  };
  latestRequest.set(key, request.seq);
  inflight.set(key, request);
  return request;
}

export async function prefetchStaleQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  staleTime = 60_000,
  { force = false }: { force?: boolean } = {},
): Promise<T> {
  const startedGeneration = generation;
  const current = cache.get(key);
  if (!force && current && Date.now() - current.updatedAt < staleTime)
    return current.data as T;
  let request = inflight.get(key);
  if (force || !request || request.version !== (versions.get(key) || 0))
    request = startRequest(key, fetcher);
  try {
    const data = (await request.promise) as T;
    const stillValid =
      startedGeneration === generation &&
      latestRequest.get(key) === request.seq &&
      (versions.get(key) || 0) === request.version;
    if (stillValid) {
      const merge = mergers.get(key);
      const value = (merge ? merge(data, cache.get(key)?.data) : data) as T;
      storeCache(key, value);
      return value;
    }
    const cached = cache.get(key);
    return (cached ? cached.data : data) as T;
  } finally {
    if (inflight.get(key) === request) inflight.delete(key);
  }
}

function subscribe(key: string, listener: () => void) {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(key);
  };
}

export function useStaleQuery<T>(
  rawKey: string,
  fetcher: () => Promise<T>,
  enabled = true,
  options: {
    staleTime?: number;
    revision?: unknown;
    persist?: boolean;
    keepPrevious?: boolean;
    isEmpty?: (data: T) => boolean;
    merge?: (fresh: T, current: T | undefined) => T;
  } = {},
) {
  const staleTime = options.staleTime ?? 30_000;
  const { clubId, accountId } = useClub();
  const key = queryKey(accountId, clubId, rawKey);
  if (options.persist && !persisted.has(key)) {
    persisted.add(key);
    if (typeof window !== "undefined" && !cache.has(key)) {
      const stored = readPersisted(key);
      if (stored) cache.set(key, { data: stored.data, updatedAt: 0 });
    }
  }
  if (options.merge) mergers.set(key, options.merge as (fresh: unknown, current: unknown) => unknown);
  const entry = useSyncExternalStore(
    useCallback((listener) => subscribe(key, listener), [key]),
    () => cache.get(key),
    () => undefined,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [failure, setFailure] = useState<{ key: string; error: Error } | null>(
    null,
  );
  const fetcherRef = useRef(fetcher);
  const activeKey = useRef(key);
  useEffect(() => {
    activeKey.current = key;
    return () => {
      activeKey.current = "";
    };
  }, [key]);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const load = useCallback(
    async (force: boolean) => {
      if (!enabled) return false;
      const current = cache.get(key);
      if (!force && current && Date.now() - current.updatedAt < staleTime)
        return true;
      setIsRefreshing(Boolean(current));
      try {
        await prefetchStaleQuery(key, () => fetcherRef.current(), staleTime, {
          force,
        });
        if (activeKey.current === key) setFailure(null);
        return true;
      } catch (value) {
        if (activeKey.current !== key) return false;
        setFailure({
          key,
          error:
            value instanceof Error
              ? value
              : new Error("Não foi possível atualizar os dados."),
        });
        return false;
      } finally {
        if (activeKey.current === key) setIsRefreshing(false);
      }
    },
    [enabled, key, staleTime],
  );

  const refresh = useCallback(() => load(true), [load]);

  const setData = useCallback(
    (next: T | ((current: T | undefined) => T)) => setQueryData(key, next),
    [key],
  );
  const getData = useCallback(() => getQueryData<T>(key), [key]);

  useEffect(() => {
    void Promise.resolve().then(() => load(false));
  }, [load]);

  const revision = options.revision;
  const lastRevision = useRef(revision);
  useEffect(() => {
    if (Object.is(lastRevision.current, revision)) return;
    lastRevision.current = revision;
    void load(true);
  }, [load, revision]);

  const [previous, setPrevious] = useState<{ data: unknown } | null>(null);
  if (options.keepPrevious && entry && previous?.data !== entry.data)
    setPrevious({ data: entry.data });

  const error = failure?.key === key ? failure.error : null;
  const shown =
    entry !== undefined
      ? (entry.data as T)
      : options.keepPrevious && previous
        ? (previous.data as T)
        : undefined;
  const isInitialLoading = enabled && entry === undefined && !error;
  const isEmptyFn = options.isEmpty;
  const status: QueryStatus =
    entry === undefined
      ? error
        ? "error"
        : "loading"
      : isEmptyFn?.(entry.data as T)
        ? "empty"
        : "ready";
  return {
    data: shown,
    status,
    isPlaceholder: entry === undefined && shown !== undefined,
    isInitialLoading,
    isRefreshing,
    error,
    refresh,
    refetch: refresh,
    setData,
    getData,
  };
}

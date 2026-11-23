"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useClub } from "@/components/club-provider";

/**
 * A small shared query cache (stale-while-revalidate).
 *
 * - Every hook instance that uses the same key reads the same entry and re-renders when it
 *   changes, so an optimistic update made by one screen (ranking) is seen by another (quick
 *   voting deck) immediately.
 * - Each `setData` is a mutation: a response from a request that started before the latest
 *   mutation, or that was superseded by a newer request for the same key, is discarded. This
 *   keeps a slow background refresh from overwriting an optimistic vote or comment.
 */
type CacheEntry = { data: unknown; updatedAt: number };
type Request = { promise: Promise<unknown>; seq: number; version: number };

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Request>();
/** Mutation counter per key (bumped by setData). */
const versions = new Map<string, number>();
/** Sequence number of the newest request started per key. */
const latestRequest = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();
let requestSeq = 0;
let generation = 0;

function emit(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

function storeCache(key: string, data: unknown) {
  cache.delete(key);
  cache.set(key, { data, updatedAt: Date.now() });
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

export function clearQueryCache() {
  generation++;
  const keys = Array.from(cache.keys());
  cache.clear();
  inflight.clear();
  versions.clear();
  latestRequest.clear();
  keys.forEach(emit);
}

/** Writes (or updates) cached data for a key and marks it as mutated. */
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

/**
 * Returns fresh cached data or fetches it. A non-forced call reuses a compatible in-flight
 * request; `force` always starts a new one (an older request may predate a write).
 */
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
      storeCache(key, data);
      return data;
    }
    // Superseded by a newer request or by a local mutation: keep what is cached.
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
    /** When this value changes, the data is refetched in the background (kept on screen). */
    revision?: unknown;
  } = {},
) {
  const staleTime = options.staleTime ?? 30_000;
  const { clubId, accountId } = useClub();
  const key = queryKey(accountId, clubId, rawKey);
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
      if (!enabled) return;
      const current = cache.get(key);
      if (!force && current && Date.now() - current.updatedAt < staleTime)
        return;
      setIsRefreshing(Boolean(current));
      try {
        await prefetchStaleQuery(key, () => fetcherRef.current(), staleTime, {
          force,
        });
        if (activeKey.current === key) setFailure(null);
      } catch (value) {
        if (activeKey.current !== key) return;
        setFailure({
          key,
          error:
            value instanceof Error
              ? value
              : new Error("Não foi possível atualizar os dados."),
        });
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

  const error = failure?.key === key ? failure.error : null;
  return {
    data: entry?.data as T | undefined,
    isInitialLoading: enabled && entry === undefined && !error,
    isRefreshing,
    error,
    refresh,
    setData,
  };
}

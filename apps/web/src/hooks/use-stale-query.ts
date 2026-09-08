"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useClub } from "@/components/club-provider";

type CacheEntry = { data: unknown; updatedAt: number };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
function storeCache(key: string, data: unknown) {
  cache.delete(key);
  cache.set(key, { data, updatedAt: Date.now() });
  while (cache.size > 200) cache.delete(cache.keys().next().value!);
}
let generation = 0;
export function clearQueryCache() {
  generation++;
  cache.clear();
  inflight.clear();
}

export async function prefetchStaleQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  staleTime = 60_000,
) {
  const startedGeneration = generation;
  const current = cache.get(key);
  if (current && Date.now() - current.updatedAt < staleTime)
    return current.data as T;
  let request = inflight.get(key) as Promise<T> | undefined;
  if (!request) {
    request = fetcher();
    inflight.set(key, request);
  }
  try {
    const data = await request;
    if (startedGeneration === generation) storeCache(key, data);
    return data;
  } finally {
    if (inflight.get(key) === request) inflight.delete(key);
  }
}

export function useStaleQuery<T>(
  rawKey: string,
  fetcher: () => Promise<T>,
  enabled = true,
  options: { staleTime?: number } = {},
) {
  const staleTime = options.staleTime ?? 30_000;
  const { clubId, accountId } = useClub();
  const key = `${accountId || "anonymous"}:${clubId || "personal"}:${rawKey}`;
  const cached = cache.get(key);
  const [data, setData] = useState<T | undefined>(
    cached?.data as T | undefined,
  );
  const [isInitialLoading, setIsInitialLoading] = useState(
    enabled && cached === undefined,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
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
      if (!force && current && Date.now() - current.updatedAt < staleTime) {
        setData(current.data as T);
        setIsInitialLoading(false);
        setIsRefreshing(false);
        return;
      }
      setIsInitialLoading(!current);
      setIsRefreshing(Boolean(current));
      try {
        const next = await prefetchStaleQuery(
          key,
          fetcherRef.current,
          force ? 0 : staleTime,
        );
        if (activeKey.current !== key) return;
        setData(next);
        setError(null);
      } catch (value) {
        if (activeKey.current !== key) return;
        setError(
          value instanceof Error
            ? value
            : new Error("Não foi possível atualizar os dados."),
        );
      } finally {
        if (activeKey.current === key) {
          setIsInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [enabled, key, staleTime],
  );

  const refresh = useCallback(() => load(true), [load]);

  const setQueryData = useCallback(
    (next: T) => {
      storeCache(key, next);
      setData(next);
    },
    [key],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const nextCached = cache.get(key);
      setData(nextCached?.data as T | undefined);
      setIsInitialLoading(enabled && !nextCached);
      void load(false);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, load]);

  return {
    data,
    isInitialLoading,
    isRefreshing,
    error,
    refresh,
    setData: setQueryData,
  };
}

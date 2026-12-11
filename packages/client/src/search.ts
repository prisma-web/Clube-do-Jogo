import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, type QueryFunctionContext, type QueryKey } from '@tanstack/react-query';

export const SEARCH = {
  debounceMs: 300,
  minLength: 2,
  gcTime: 60_000,
  staleTime: 60_000,
} as const;

export const searchTerm = (text: string) => text.trim();

export function settle(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export function debouncedSearch<T>(run: (signal: AbortSignal) => Promise<T>, delay: number = SEARCH.debounceMs) {
  return async ({ signal }: Pick<QueryFunctionContext, 'signal'>): Promise<T> => {
    await settle(delay, signal);
    return run(signal);
  };
}

export interface DebouncedSearch<T> {
  term: string;
  active: boolean;
  data: T | undefined;
  error: Error | null;
  waiting: boolean;
}

export function useDebouncedSearch<T>(input: {
  text: string;
  queryKey: (term: string) => QueryKey;
  search: (term: string, signal: AbortSignal) => Promise<T>;
  enabled?: boolean;
  minLength?: number;
  delay?: number;
  staleTime?: number;
}): DebouncedSearch<T> {
  const term = searchTerm(input.text);
  const active = (input.enabled ?? true) && term.length >= (input.minLength ?? SEARCH.minLength);
  const query = useQuery<T, Error>({
    queryKey: input.queryKey(term),
    enabled: active,
    queryFn: debouncedSearch((signal) => input.search(term, signal), input.delay),
    placeholderData: keepPreviousData,
    staleTime: input.staleTime ?? SEARCH.staleTime,
    gcTime: SEARCH.gcTime,
  });
  return {
    term,
    active,
    data: active ? query.data : undefined,
    error: active ? query.error : null,
    waiting: active && (query.isFetching || query.isPlaceholderData),
  };
}

export function useDebouncedValue<T>(value: T, delay: number = SEARCH.debounceMs): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [delay, value]);
  return settled;
}

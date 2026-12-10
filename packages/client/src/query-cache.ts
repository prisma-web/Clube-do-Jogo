import { hashKey, QueryClient, type Query, type QueryKey } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { persistQueryClientRestore, persistQueryClientSubscribe, removeOldestQuery, type PersistedClient } from '@tanstack/query-persist-client-core';
import type { ClientSession } from './session';

export const QUERY_TIMES = {
  staleTime: 60_000,
  gcTime: 30 * 60_000,
} as const;

export const PERSISTED_CACHE = {
  version: 1,
  maxAge: 3 * 24 * 60 * 60_000,
  throttle: 2_000,
  nodeBudget: 20_000,
} as const;

const PERSISTED_HEADS: ReadonlySet<string> = new Set([
  'diary',
  'game',
  'club',
  'clubs',
  'explore',
  'notifications',
  'rewards',
  'mugshots',
  'discovery',
  'goty',
  'pending-votes',
  'meetings',
  'retrospective',
  'club-appearance',
  'notes-cycle-periods',
]);

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;

export const staleTimeOf = ({ staleTime }: { staleTime?: number }) => (staleTime === undefined ? {} : { staleTime });

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: QUERY_TIMES.staleTime,
        gcTime: QUERY_TIMES.gcTime,
        refetchOnReconnect: true,
      },
    },
  });
}

export function isPlainData(value: unknown, budget: number = PERSISTED_CACHE.nodeBudget): boolean {
  const stack: unknown[] = [value];
  let left = budget;
  while (stack.length) {
    const item = stack.pop();
    left -= 1;
    if (left < 0) return false;
    if (item === null || typeof item === 'string' || typeof item === 'boolean') continue;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) return false;
      continue;
    }
    if (Array.isArray(item)) {
      for (const child of item) stack.push(child);
      continue;
    }
    if (typeof item !== 'object') return false;
    const proto: unknown = Object.getPrototypeOf(item);
    if (proto !== Object.prototype && proto !== null) return false;
    for (const child of Object.values(item)) {
      if (child === undefined) return false;
      stack.push(child);
    }
  }
  return true;
}

export function belongsTo(key: QueryKey, scope: Scope): boolean {
  return !scope.isDemo && !!scope.userId && key[1] === scope.sessionEpoch && key[2] === scope.userId;
}

export function persistsQuery(query: Pick<Query, 'queryKey' | 'state'>, scope: Scope): boolean {
  const head = query.queryKey[0];
  return (
    query.state.status === 'success' &&
    typeof head === 'string' &&
    PERSISTED_HEADS.has(head) &&
    belongsTo(query.queryKey, scope) &&
    isPlainData(query.state.data)
  );
}

export function rescope(client: PersistedClient, scope: Scope): PersistedClient {
  const queries = client.clientState.queries.flatMap((query) => {
    const key = query.queryKey;
    if (scope.isDemo || !scope.userId || key[2] !== scope.userId || typeof key[0] !== 'string' || !PERSISTED_HEADS.has(key[0])) return [];
    const queryKey = [key[0], scope.sessionEpoch, ...key.slice(2)];
    return [{ ...query, queryKey, queryHash: hashKey(queryKey) }];
  });
  return { ...client, clientState: { ...client.clientState, queries } };
}

export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const persistedCacheKey = (userId: string) => `clube-do-jogo:queries:${userId}`;

export function persistQueries(input: { queryClient: QueryClient; storage: CacheStorage; scope: Scope; buster: string }): { restored: Promise<void>; stop: () => void } {
  const { queryClient, storage, scope } = input;
  if (scope.isDemo || !scope.userId) return { restored: Promise.resolve(), stop: () => undefined };
  const buster = `${PERSISTED_CACHE.version}:${input.buster}`;
  const persister = createAsyncStoragePersister({
    storage,
    key: persistedCacheKey(scope.userId),
    throttleTime: PERSISTED_CACHE.throttle,
    deserialize: (text) => rescope(JSON.parse(text) as PersistedClient, scope),
    retry: removeOldestQuery,
  });
  let stopped = false;
  let unsubscribe: () => void = () => undefined;
  const restored = persistQueryClientRestore({ queryClient, persister, buster, maxAge: PERSISTED_CACHE.maxAge })
    .catch(() => undefined)
    .then(() => {
      if (stopped) return;
      unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
        buster,
        dehydrateOptions: { shouldDehydrateQuery: (query) => persistsQuery(query, scope) },
      });
    });
  return {
    restored,
    stop: () => {
      stopped = true;
      unsubscribe();
    },
  };
}

export function writeQuery<T>(queryClient: QueryClient, queryKey: QueryKey, next: T | ((current: T | undefined) => T)): T | undefined {
  const written = queryClient.setQueryData<T>(queryKey, next as T | ((current: T | undefined) => T | undefined));
  void queryClient.cancelQueries({ queryKey, exact: true });
  return written;
}

export function patchQuery<T>(queryClient: QueryClient, queryKey: QueryKey, update: (current: T) => T): boolean {
  if (queryClient.getQueryData<T>(queryKey) === undefined) return false;
  writeQuery<T>(queryClient, queryKey, (current) => update(current as T));
  return true;
}

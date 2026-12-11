import { hashKey, QueryClient, type Query, type QueryKey } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { persistQueryClientRestore, persistQueryClientSave, removeOldestQuery, type PersistedClient } from '@tanstack/query-persist-client-core';
import type { ClientSession } from './session';

export const QUERY_TIMES = {
  staleTime: 60_000,
  gcTime: 30 * 60_000,
} as const;

export const PERSISTED_CACHE = {
  version: 1,
  maxAge: 3 * 24 * 60 * 60_000,
  throttle: 10_000,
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
      if (child !== undefined) stack.push(child);
    }
  }
  return true;
}

export function belongsTo(key: QueryKey, scope: Scope): boolean {
  return !scope.isDemo && !!scope.userId && key[1] === scope.sessionEpoch && key[2] === scope.userId;
}

export function isPersistable(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  const head = query.queryKey[0];
  return query.state.status === 'success' && typeof head === 'string' && PERSISTED_HEADS.has(head) && isPlainData(query.state.data);
}

export function persistsQuery(query: Pick<Query, 'queryKey' | 'state'>, scope: Scope): boolean {
  return belongsTo(query.queryKey, scope) && isPersistable(query);
}

export function rescope(client: PersistedClient, scope: Scope): PersistedClient {
  const queries = client.clientState.queries.flatMap((query) => {
    const key = query.queryKey;
    if (scope.isDemo || !scope.userId || key[2] !== scope.userId || typeof key[0] !== 'string' || !PERSISTED_HEADS.has(key[0])) return [];
    const queryKey = [key[0], scope.sessionEpoch, ...key.slice(2)];
    return [{ ...query, queryKey, queryHash: hashKey(queryKey), state: { ...query.state, isInvalidated: true } }];
  });
  return { ...client, clientState: { mutations: [], queries } };
}

export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): string[];
}

const PERSISTED_PREFIX = 'clube-do-jogo:queries:';

export const persistedCacheKey = (userId: string) => `${PERSISTED_PREFIX}${userId}`;

export function forgetStoredQueries(storage: CacheStorage, keep: string | null = null): void {
  for (const key of storage.keys()) {
    if (key.startsWith(PERSISTED_PREFIX) && key !== (keep && persistedCacheKey(keep))) storage.removeItem(key);
  }
}

export interface PersistedQueries {
  restored: Promise<void>;
  flush(): void;
  stop(): void;
}

export function persistQueries(input: { queryClient: QueryClient; storage: CacheStorage; scope: Scope; buster: string }): PersistedQueries {
  const { queryClient, storage, scope } = input;
  if (scope.isDemo || !scope.userId) return { restored: Promise.resolve(), flush: () => undefined, stop: () => undefined };
  const buster = `${PERSISTED_CACHE.version}:${input.buster}`;
  let stopped = false;
  const persister = createAsyncStoragePersister({
    storage: {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        if (!stopped) storage.setItem(key, value);
      },
      removeItem: (key) => {
        if (!stopped) storage.removeItem(key);
      },
    },
    key: persistedCacheKey(scope.userId),
    throttleTime: 0,
    deserialize: (text) => rescope(JSON.parse(text) as PersistedClient, scope),
    retry: removeOldestQuery,
  });
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  let unsubscribe: () => void = () => undefined;
  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (stopped || !dirty) return;
    dirty = false;
    void persistQueryClientSave({
      queryClient,
      persister,
      buster,
      dehydrateOptions: { shouldDehydrateQuery: (query) => persistsQuery(query, scope), shouldDehydrateMutation: () => false },
    }).catch(() => undefined);
  };
  const restored = persistQueryClientRestore({ queryClient, persister, buster, maxAge: PERSISTED_CACHE.maxAge })
    .catch(() => undefined)
    .then(() => {
      if (stopped) return;
      unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'added' && event.type !== 'removed' && event.type !== 'updated') return;
        dirty = true;
        if (timer === null) timer = setTimeout(flush, PERSISTED_CACHE.throttle);
      });
    });
  return {
    restored,
    flush,
    stop: () => {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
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

export interface QueryCacheKeeper {
  start(scope: Scope): PersistedQueries;
  flush(): void;
  drop(): void;
  forget(): void;
}

export function createQueryCacheKeeper(input: { queryClient: QueryClient; storage: CacheStorage; buster: string }): QueryCacheKeeper {
  const { queryClient, storage, buster } = input;
  let running: PersistedQueries | null = null;
  const stop = () => {
    running?.stop();
    running = null;
  };
  return {
    start(scope) {
      stop();
      if (!scope.isDemo && scope.userId) forgetStoredQueries(storage, scope.userId);
      const started = persistQueries({ queryClient, storage, scope, buster });
      running = started;
      return {
        ...started,
        stop: () => {
          started.stop();
          if (running === started) running = null;
        },
      };
    },
    flush: () => running?.flush(),
    drop() {
      stop();
      void queryClient.cancelQueries();
      queryClient.clear();
    },
    forget() {
      stop();
      forgetStoredQueries(storage);
    },
  };
}

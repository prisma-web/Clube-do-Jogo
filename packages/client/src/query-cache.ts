import { hashKey, onlineManager, QueryClient, type Query, type QueryKey } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { persistQueryClientRestore, persistQueryClientSave, removeOldestQuery, type PersistedClient } from '@tanstack/query-persist-client-core';
import type { ClientSession } from './session';

export const QUERY_TIMES = {
  staleTime: 60_000,
  gcTime: 30 * 60_000,
  focusRefetchAfter: 5 * 60_000,
  retryDelay: 4_000,
} as const;

const SESSION_TIMEOUT = /cf-api auth 0: timeout/;
const OVERLOAD_ERROR = /57014|PGRST00[0-3]|timeout|timed out|fetch failed|network|(?:\b|_)(429|5\d\d)\b/i;
const ACCESS_REFUSED = /(?:\b|_)(42501|P0001|P0002|403|404)\b/;

function errorText(error: unknown): string {
  const parts: unknown[] = [];
  const seen = new Set<unknown>();
  let at = error;
  while (at && typeof at === 'object' && !seen.has(at)) {
    seen.add(at);
    const { code, status, message, cause } = at as { code?: unknown; status?: unknown; message?: unknown; cause?: unknown };
    parts.push(code, status, message);
    at = cause;
  }
  if (typeof at !== 'object') parts.push(at);
  return parts.filter(part => part !== undefined && part !== null).join(' ');
}

const sessionTimedOut = (error: unknown) => SESSION_TIMEOUT.test(errorText(error));

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < 1 && (sessionTimedOut(error) || !OVERLOAD_ERROR.test(errorText(error)));
}

export const retryOnlyWhenPaused = () => !onlineManager.isOnline();

export function queryRetryDelay(): number {
  return QUERY_TIMES.retryDelay + Math.round(Math.random() * QUERY_TIMES.retryDelay);
}

export function refetchWhenOld(query: { state: { dataUpdatedAt: number } }): boolean {
  return Date.now() - query.state.dataUpdatedAt > QUERY_TIMES.focusRefetchAfter;
}

export const PERSISTED_CACHE = {
  version: 2,
  maxAge: 3 * 24 * 60 * 60_000,
  throttle: 10_000,
  nodeBudget: 20_000,
  totalBudget: 80_000,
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
  'link',
]);

const UNPERSISTED_CLUB_PARTS: ReadonlySet<unknown> = new Set(['thread']);

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;

export const staleTimeOf = ({ staleTime }: { staleTime?: number }) => (staleTime === undefined ? {} : { staleTime });

export function createQueryClient(waitingForSession: () => boolean = () => false): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => waitingForSession() || shouldRetryQuery(failureCount, error),
        retryDelay: (_failureCount, error) => (waitingForSession() || sessionTimedOut(error) ? 0 : queryRetryDelay()),
        staleTime: QUERY_TIMES.staleTime,
        gcTime: QUERY_TIMES.gcTime,
        refetchOnWindowFocus: refetchWhenOld,
        refetchOnReconnect: refetchWhenOld,
      },
    },
  });
}

export function plainSize(value: unknown, budget: number = PERSISTED_CACHE.nodeBudget): number | null {
  const stack: unknown[] = [value];
  let size = 0;
  while (stack.length) {
    const item = stack.pop();
    size += 1;
    if (size > budget) return null;
    if (item === null || typeof item === 'string' || typeof item === 'boolean') continue;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) return null;
      continue;
    }
    if (Array.isArray(item)) {
      for (const child of item) stack.push(child);
      continue;
    }
    if (typeof item !== 'object') return null;
    const proto: unknown = Object.getPrototypeOf(item);
    if (proto !== Object.prototype && proto !== null) return null;
    for (const child of Object.values(item)) {
      if (child !== undefined) stack.push(child);
    }
  }
  return size;
}

export const isPlainData = (value: unknown, budget: number = PERSISTED_CACHE.nodeBudget) => plainSize(value, budget) !== null;

const sizes = new WeakMap<object, number | null>();

function measured(data: unknown): number | null {
  if (data === null || typeof data !== 'object') return plainSize(data);
  const known = sizes.get(data);
  if (known !== undefined) return known;
  const size = plainSize(data);
  sizes.set(data, size);
  return size;
}

export function belongsTo(key: QueryKey, scope: Scope): boolean {
  return !scope.isDemo && !!scope.userId && key[1] === scope.sessionEpoch && key[2] === scope.userId;
}

function persistedKind(key: QueryKey): boolean {
  const head = key[0];
  if (typeof head !== 'string' || !PERSISTED_HEADS.has(head)) return false;
  return !(head === 'club' && UNPERSISTED_CLUB_PARTS.has(key[4]));
}

const refusedCopies = new WeakMap<object, number>();

const isRefused = ({ status, error }: Query['state']) => status === 'error' && ACCESS_REFUSED.test(errorText(error));

function worthSaving(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  const { queryKey, state } = query;
  if (!persistedKind(queryKey) || state.data === undefined) return false;
  return !isRefused(state) && refusedCopies.get(query) !== state.dataUpdatedAt;
}

export function isPersistable(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  return worthSaving(query) && measured(query.state.data) !== null;
}

export function persistsQuery(query: Pick<Query, 'queryKey' | 'state'>, scope: Scope): boolean {
  return belongsTo(query.queryKey, scope) && isPersistable(query);
}

export function selectPersisted(queries: readonly Pick<Query, 'queryKey' | 'queryHash' | 'state'>[], scope: Scope, budget: number = PERSISTED_CACHE.totalBudget): Set<string> {
  const candidates = queries
    .filter((query) => belongsTo(query.queryKey, scope) && worthSaving(query))
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  const picked = new Set<string>();
  let left = budget;
  for (const query of candidates) {
    const size = measured(query.state.data);
    if (size === null || size > left) continue;
    left -= size;
    picked.add(query.queryHash);
  }
  return picked;
}

export function rescope(client: PersistedClient, scope: Scope): PersistedClient {
  const queries = client.clientState.queries.flatMap((query) => {
    const key = query.queryKey;
    if (scope.isDemo || !scope.userId || key[2] !== scope.userId || !persistedKind(key)) return [];
    const queryKey = [key[0], scope.sessionEpoch, ...key.slice(2)];
    return [{ ...query, queryKey, queryHash: hashKey(queryKey), state: { ...query.state, isInvalidated: true } }];
  });
  return { ...client, clientState: { mutations: [], queries } };
}

function withoutFailures(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.map((query) => ({ ...query, state: { ...query.state, status: 'success' as const, error: null, fetchFailureCount: 0, fetchFailureReason: null } }));
  return { ...client, clientState: { ...client.clientState, queries } };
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

export type IdleScheduler = (run: () => void) => () => void;

const runNow: IdleScheduler = (run) => {
  run();
  return () => undefined;
};

export function persistQueries(input: { queryClient: QueryClient; storage: CacheStorage; scope: Scope; buster: string; idle?: IdleScheduler }): PersistedQueries {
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
    serialize: (client) => JSON.stringify(withoutFailures(client)),
    deserialize: (text) => rescope(JSON.parse(text) as PersistedClient, scope),
    retry: removeOldestQuery,
  });
  const idle = input.idle ?? runNow;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let cancelIdle: (() => void) | null = null;
  let dirty = false;
  let unsubscribe: () => void = () => undefined;
  const save = () => {
    cancelIdle = null;
    if (stopped || !dirty) return;
    dirty = false;
    const picked = selectPersisted(queryClient.getQueryCache().getAll(), scope);
    void persistQueryClientSave({
      queryClient,
      persister,
      buster,
      dehydrateOptions: { shouldDehydrateQuery: (query) => picked.has(query.queryHash), shouldDehydrateMutation: () => false },
    }).catch(() => undefined);
  };
  const clearSchedule = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    cancelIdle?.();
    cancelIdle = null;
  };
  const flush = () => {
    clearSchedule();
    save();
  };
  const later = () => {
    timer = null;
    if (!stopped && dirty && cancelIdle === null) cancelIdle = idle(save);
  };
  const restored = persistQueryClientRestore({ queryClient, persister, buster, maxAge: PERSISTED_CACHE.maxAge })
    .catch(() => undefined)
    .then(() => {
      if (stopped) return;
      unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'added' && event.type !== 'removed' && event.type !== 'updated') return;
        if (isRefused(event.query.state)) refusedCopies.set(event.query, event.query.state.dataUpdatedAt);
        dirty = true;
        if (timer === null && cancelIdle === null) timer = setTimeout(later, PERSISTED_CACHE.throttle);
      });
    });
  return {
    restored,
    flush,
    stop: () => {
      stopped = true;
      clearSchedule();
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

export function failQuery(queryClient: QueryClient, queryKey: QueryKey, error: unknown, startedAt: number): void {
  const query = queryClient.getQueryCache().build(queryClient, { queryKey });
  const { dataUpdatedAt, fetchStatus, errorUpdateCount } = query.state;
  if (dataUpdatedAt >= startedAt || fetchStatus === 'fetching') return;
  query.setState({ status: 'error', error: error as Error, errorUpdatedAt: Date.now(), errorUpdateCount: errorUpdateCount + 1 });
}

export interface QueryCacheKeeper {
  start(scope: Scope): PersistedQueries;
  flush(): void;
  drop(): void;
  forget(): void;
}

export function createQueryCacheKeeper(input: { queryClient: QueryClient; storage: CacheStorage; buster: string; idle?: IdleScheduler }): QueryCacheKeeper {
  const { queryClient, storage, buster, idle } = input;
  let running: PersistedQueries | null = null;
  const stop = () => {
    running?.stop();
    running = null;
  };
  return {
    start(scope) {
      stop();
      if (!scope.isDemo && scope.userId) forgetStoredQueries(storage, scope.userId);
      const started = persistQueries({ queryClient, storage, scope, buster, idle });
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

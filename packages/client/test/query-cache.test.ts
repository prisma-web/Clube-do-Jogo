import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { onlineManager, QueryClient, QueryObserver, type QueryKey } from '@tanstack/react-query';
import { CfAuthError, clubRpcError, createDataClient, DataError } from '@clube-do-jogo/data';
import { keys } from '../src/keys';
import {
  belongsTo,
  createQueryCacheKeeper,
  createQueryClient,
  failQuery,
  isPlainData,
  PERSISTED_CACHE,
  refetchWhenOld,
  shouldRetryQuery,
  persistedCacheKey,
  persistQueries,
  persistsQuery,
  QUERY_TIMES,
  selectPersisted,
  type CacheStorage,
} from '../src/query-cache';
import type { ClientSession } from '../src/session';

function session(sessionEpoch: number, userId: string | null = 'user-1', isDemo = false): ClientSession {
  return {
    ready: true,
    userId,
    isDemo,
    sessionEpoch,
    dataClient: createDataClient({ clubId: 'club-1' }),
    dataPort: () => null,
    newId: () => 'id',
    notify: { show: () => undefined, dismiss: () => undefined },
  };
}

function memory(): CacheStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    keys: () => [...items.keys()],
  };
}

function fakeTimers(t: { after: (fn: () => void) => void }) {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
}

async function elapse(ms: number) {
  mock.timers.tick(ms);
  await settle();
}

const saved = () => elapse(PERSISTED_CACHE.throttle);

async function storedFor(storage: CacheStorage, scope: ClientSession, data: Record<string, unknown>) {
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope, buster: 'b' });
  await running.restored;
  for (const [gameId, value] of Object.entries(data)) client.setQueryData(keys.game(scope, gameId), value);
  running.flush();
  await settle();
  running.stop();
}

test('the shared client keeps visited data for the session and treats it as fresh for a minute', () => {
  const client = createQueryClient();
  const defaults = client.getDefaultOptions().queries;
  assert.equal(defaults?.staleTime, QUERY_TIMES.staleTime);
  assert.equal(defaults?.gcTime, QUERY_TIMES.gcTime);
  assert.ok(QUERY_TIMES.gcTime >= 10 * QUERY_TIMES.staleTime);
});

test('only plain JSON data is persisted', () => {
  assert.equal(isPlainData({ a: [1, 'b', null, { c: true }] }), true);
  assert.equal(isPlainData({ title: 'Hades', cover: undefined }), true);
  assert.equal(isPlainData([1, undefined]), false);
  assert.equal(isPlainData(new Map()), false);
  assert.equal(isPlainData({ when: new Date() }), false);
  assert.equal(isPlainData(Number.NaN), false);
  assert.equal(isPlainData(Array.from({ length: 50 }, () => 1), 20), false);
});

test('a query belongs to the signed-in member of the current session only', () => {
  const s = session(3);
  assert.equal(belongsTo(keys.game(s, 'g'), s), true);
  assert.equal(belongsTo(keys.game(session(2), 'g'), s), false);
  assert.equal(belongsTo(keys.game(session(3, 'user-2'), 'g'), s), false);
  const demo = session(3, 'demo-user', true);
  assert.equal(belongsTo(keys.game(demo, 'g'), demo), false);
});

test('account, invite, billing, note images and club-dependent discovery data never reach the disk', () => {
  const s = session(1);
  const client = new QueryClient();
  client.setQueryData(keys.sessions(s), [{ id: 'device' }]);
  client.setQueryData(keys.invites(s, 'club-1'), [{ token: 't' }]);
  client.setQueryData(keys.purchases(s, 'club-1'), []);
  client.setQueryData(keys.discovery(s, 'popular'), [{ id: 'g' }]);
  client.setQueryData(keys.noteSnapshots(s, 'g', '2026-12'), [{ id: 'n', imageDataUrl: 'data:image/webp;base64,AAAA' }]);
  client.setQueryData(keys.game(s, 'g'), { id: 'g', title: 'Hades' });
  const persisted = client.getQueryCache().getAll().filter((query) => persistsQuery(query, s)).map((query) => query.queryKey[0]);
  assert.deepEqual(persisted, ['game']);
});

test('changes are written once the throttle has passed, or at once on flush, never on every change', async (t) => {
  fakeTimers(t);
  const storage = memory();
  const s = session(1);
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope: s, buster: 'b' });
  await running.restored;
  let writes = 0;
  const setItem = storage.setItem;
  storage.setItem = (key, value) => {
    writes += 1;
    setItem(key, value);
  };
  client.setQueryData(keys.game(s, 'g1'), { id: 'g1' });
  client.setQueryData(keys.game(s, 'g2'), { id: 'g2' });
  await elapse(PERSISTED_CACHE.throttle - 1);
  assert.equal(writes, 0);
  await elapse(1);
  assert.equal(writes, 1);
  assert.match(storage.items.get(persistedCacheKey('user-1')) ?? '', /g2/);
  client.setQueryData(keys.game(s, 'g3'), { id: 'g3' });
  running.flush();
  await settle();
  assert.equal(writes, 2);
  await saved();
  assert.equal(writes, 2);
  running.stop();
});

test('the cache survives a restart under the new session epoch, painted at once but refetched', async (t) => {
  fakeTimers(t);
  const storage = memory();
  const before = session(1);
  const first = new QueryClient();
  const running = persistQueries({ queryClient: first, storage, scope: before, buster: 'build-1' });
  await running.restored;
  first.setQueryData(keys.game(before, 'g1'), { id: 'g1', title: 'Hades' });
  first.setQueryData(keys.cycles(before), [{ month: '2026-12' }]);
  first.setQueryData(keys.followPeople(before), new Map([['a', 1]]));
  first.setQueryData(keys.sessions(before), [{ id: 'device' }]);
  await saved();
  running.stop();
  assert.ok(storage.items.has(persistedCacheKey('user-1')));

  const after = session(4);
  const second = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const restored = persistQueries({ queryClient: second, storage, scope: after, buster: 'build-1' });
  await restored.restored;
  restored.stop();
  assert.deepEqual(second.getQueryData(keys.game(after, 'g1')), { id: 'g1', title: 'Hades' });
  assert.deepEqual(second.getQueryData(keys.cycles(after)), [{ month: '2026-12' }]);
  assert.equal(second.getQueryData(keys.game(before, 'g1')), undefined);
  assert.equal(second.getQueryData(keys.followPeople(after)), undefined);
  assert.equal(second.getQueryData(keys.sessions(after)), undefined);
  const game = second.getQueryCache().find({ queryKey: keys.game(after, 'g1'), exact: true });
  assert.equal(game?.state.isInvalidated, true);
  assert.equal(game?.isStaleByTime(Infinity), true);
});

test('queries of another member inside the stored copy are never restored', async () => {
  const storage = memory();
  const mine = session(1);
  await storedFor(storage, mine, { g1: { id: 'g1' } });
  const key = persistedCacheKey('user-1');
  const stored = JSON.parse(storage.items.get(key) ?? '{}') as { clientState: { queries: { queryKey: unknown[]; queryHash: string }[] } };
  const foreign = structuredClone(stored.clientState.queries[0]);
  foreign.queryKey = keys.game(session(1, 'user-2'), 'secret') as unknown as unknown[];
  foreign.queryHash = JSON.stringify(foreign.queryKey);
  stored.clientState.queries.push(foreign);
  storage.items.set(key, JSON.stringify(stored));

  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope: session(2), buster: 'b' });
  await running.restored;
  running.stop();
  assert.deepEqual(client.getQueryCache().getAll().map((query) => query.queryKey[3]), ['g1']);
});

test('a new build discards the stored cache, and another member never reads it', async () => {
  const storage = memory();
  await storedFor(storage, session(1), { g1: { id: 'g1' } });

  const other = new QueryClient();
  const otherMember = persistQueries({ queryClient: other, storage, scope: session(2, 'user-2'), buster: 'b' });
  await otherMember.restored;
  otherMember.stop();
  assert.equal(other.getQueryCache().getAll().length, 0);

  const rebuilt = new QueryClient();
  const next = persistQueries({ queryClient: rebuilt, storage, scope: session(2), buster: 'build-2' });
  await next.restored;
  next.stop();
  assert.equal(rebuilt.getQueryCache().getAll().length, 0);
  assert.equal(storage.items.has(persistedCacheKey('user-1')), false);
});

test('demo sessions are not persisted', async (t) => {
  fakeTimers(t);
  const storage = memory();
  const demo = session(1, 'demo-user', true);
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope: demo, buster: 'b' });
  await running.restored;
  client.setQueryData(keys.game(demo, 'g1'), { id: 'g1' });
  running.flush();
  await saved();
  running.stop();
  assert.equal(storage.items.size, 0);
});

function keeperFor(storage: CacheStorage) {
  const queryClient = new QueryClient();
  return { queryClient, keeper: createQueryCacheKeeper({ queryClient, storage, buster: 'b' }) };
}

test('sign-out deletes the stored copy, and a write already scheduled does not bring it back', async (t) => {
  fakeTimers(t);
  const storage = memory();
  storage.items.set('clube-do-jogo:prefs', 'kept');
  const { queryClient, keeper } = keeperFor(storage);
  const s = session(1);
  await keeper.start(s).restored;
  queryClient.setQueryData(keys.game(s, 'g1'), { id: 'g1' });
  await saved();
  assert.ok(storage.items.has(persistedCacheKey('user-1')));

  queryClient.setQueryData(keys.game(s, 'g2'), { id: 'g2' });
  keeper.flush();
  keeper.forget();
  await saved();
  keeper.drop();
  await saved();
  assert.deepEqual([...storage.items.keys()], ['clube-do-jogo:prefs']);
});

test('clearing the memory cache stops persisting first, so the stored copy survives the clear', async (t) => {
  fakeTimers(t);
  const storage = memory();
  const { queryClient, keeper } = keeperFor(storage);
  const s = session(1);
  await keeper.start(s).restored;
  queryClient.setQueryData(keys.game(s, 'g1'), { id: 'g1' });
  await saved();
  keeper.drop();
  await saved();
  assert.equal(queryClient.getQueryCache().getAll().length, 0);
  assert.match(storage.items.get(persistedCacheKey('user-1')) ?? '', /g1/);
});

test('a new session epoch restores the member cache as stale', async (t) => {
  fakeTimers(t);
  const storage = memory();
  const { queryClient, keeper } = keeperFor(storage);
  const before = session(1);
  const running = keeper.start(before);
  await running.restored;
  queryClient.setQueryData(keys.game(before, 'g1'), { id: 'g1' });
  await saved();

  keeper.drop();
  running.stop();
  const after = session(2);
  await keeper.start(after).restored;
  const game = queryClient.getQueryCache().find({ queryKey: keys.game(after, 'g1'), exact: true });
  assert.deepEqual(game?.state.data, { id: 'g1' });
  assert.equal(game?.state.isInvalidated, true);
  assert.equal(queryClient.getQueryCache().getAll().length, 1);
});

test('another member signing in removes the previous member copy; demo removes nothing', async (t) => {
  fakeTimers(t);
  const storage = memory();
  await storedFor(storage, session(1), { g1: { id: 'g1' } });
  const { keeper } = keeperFor(storage);
  await keeper.start(session(2, 'demo-user', true)).restored;
  assert.ok(storage.items.has(persistedCacheKey('user-1')));
  await keeper.start(session(3, 'user-2')).restored;
  assert.equal(storage.items.has(persistedCacheKey('user-1')), false);
});

test('club chat pages stay in memory only, the rest of the club is kept on disk', () => {
  const s = session(1);
  const client = new QueryClient();
  client.setQueryData(keys.thread(s, 'cycle', 't1'), { messages: [{ id: 'm' }] });
  client.setQueryData(keys.ranking(s, '2026-12', false), [{ id: 'g' }]);
  const persisted = client.getQueryCache().getAll().filter((query) => persistsQuery(query, s)).map((query) => query.queryKey[4]);
  assert.deepEqual(persisted, ['ranking']);
});

test('the stored copy keeps within its budget, newest data first, skipping what no longer fits', (t) => {
  mock.timers.enable({ apis: ['Date'], now: 1_000 });
  t.after(() => mock.timers.reset());
  const s = session(1);
  const client = new QueryClient();
  const list = (size: number) => Array.from({ length: size - 1 }, (_, i) => i);
  client.setQueryData(keys.game(s, 'old'), list(40));
  mock.timers.tick(1);
  client.setQueryData(keys.game(s, 'big'), list(80));
  mock.timers.tick(1);
  client.setQueryData(keys.game(s, 'new'), list(30));
  const hashes = (ids: string[]) => new Set(ids.map((id) => client.getQueryCache().find({ queryKey: keys.game(s, id), exact: true })?.queryHash));
  assert.deepEqual(selectPersisted(client.getQueryCache().getAll(), s, 100), hashes(['new', 'old']));
  assert.deepEqual(selectPersisted(client.getQueryCache().getAll(), s, 120), hashes(['new', 'big']));
  assert.deepEqual(selectPersisted(client.getQueryCache().getAll(), session(1, 'user-2'), 1_000), new Set());
});

test('a scheduled write waits for an idle moment; leaving the app writes at once', async (t) => {
  fakeTimers(t);
  const storage = memory();
  const s = session(1);
  const client = new QueryClient();
  const idle: (() => void)[] = [];
  let cancelled = 0;
  const running = persistQueries({
    queryClient: client,
    storage,
    scope: s,
    buster: 'b',
    idle: (run) => {
      idle.push(run);
      return () => void (cancelled += 1);
    },
  });
  await running.restored;
  client.setQueryData(keys.game(s, 'g1'), { id: 'g1' });
  await saved();
  assert.equal(idle.length, 1);
  assert.equal(storage.items.size, 0, 'nothing written before the idle moment');
  client.setQueryData(keys.game(s, 'g2'), { id: 'g2' });
  await saved();
  assert.equal(idle.length, 1, 'one idle write is waiting already');
  idle[0]();
  await settle();
  assert.match(storage.items.get(persistedCacheKey('user-1')) ?? '', /g2/);

  client.setQueryData(keys.game(s, 'g3'), { id: 'g3' });
  await saved();
  assert.equal(idle.length, 2);
  running.flush();
  await settle();
  assert.equal(cancelled, 1, 'the flush replaces the idle write');
  assert.match(storage.items.get(persistedCacheKey('user-1')) ?? '', /g3/);
  running.stop();
});

test('queries do not retry statements the database cancelled or refused under load', () => {
  assert.equal(shouldRetryQuery(0, { code: '57014', message: 'canceling statement due to statement timeout' }), false);
  assert.equal(shouldRetryQuery(0, { status: 503, message: 'Service Unavailable' }), false);
  assert.equal(shouldRetryQuery(0, new TypeError('Network request failed')), false);
  assert.equal(shouldRetryQuery(0, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }), true);
  assert.equal(shouldRetryQuery(1, { code: 'PGRST116', message: 'no rows' }), false);
});

test('a returning focus refetches only data older than five minutes', () => {
  assert.equal(refetchWhenOld({ state: { dataUpdatedAt: Date.now() - 60_000 } }), false);
  assert.equal(refetchWhenOld({ state: { dataUpdatedAt: Date.now() - 6 * 60_000 } }), true);
});

test('coming back online refetches only data older than five minutes', async (t) => {
  t.after(() => onlineManager.setOnline(true));
  const queryClient = createQueryClient();
  let fresh = 0;
  let old = 0;
  queryClient.setQueryData(['fresh'], 'cached', { updatedAt: Date.now() - 60_000 });
  queryClient.setQueryData(['old'], 'cached', { updatedAt: Date.now() - 6 * 60_000 });
  const observers = [
    new QueryObserver(queryClient, { queryKey: ['fresh'], queryFn: async () => String(++fresh), staleTime: 0, refetchOnMount: false }),
    new QueryObserver(queryClient, { queryKey: ['old'], queryFn: async () => String(++old), staleTime: 0, refetchOnMount: false }),
  ];
  const stops = observers.map(observer => observer.subscribe(() => undefined));
  t.after(() => stops.forEach(stop => stop()));
  queryClient.mount();
  t.after(() => {
    queryClient.unmount();
    queryClient.clear();
  });
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  assert.equal(fresh, 0);
  assert.equal(old, 1);
});

async function openings(storage: CacheStorage, epoch: number, userId = 'user-1') {
  const scope = session(epoch, userId);
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope, buster: 'b' });
  await running.restored;
  const close = async () => {
    running.flush();
    await settle();
    running.stop();
  };
  return { client, scope, running, close };
}

const CYCLES = { cycles: [{ month: '2026-12' }], months: ['2026-12'], activeMonth: '2026-12' };
const NO_CYCLES = { cycles: [], months: [], activeMonth: '' };

const SAVED_LISTS: [string, (s: ClientSession) => QueryKey, unknown][] = [
  ['cycles', (s) => keys.clubCycles(s, 'club-1'), CYCLES],
  ['members', (s) => keys.members(s, false), [{ id: 'bia' }]],
  ['ranking', (s) => keys.ranking(s, '2026-12', false), [{ id: 'g1' }]],
  ['shelves', (s) => keys.shelves(s), [{ id: 'g1', status: 'playing' }]],
  ['logs', (s) => keys.logs(s, 'user-1'), [{ id: 'log-1' }]],
  ['club cards', (s) => keys.clubCards(s), [{ club_id: 'club-1' }]],
  ['notifications', (s) => keys.notificationList(s), [{ id: 'n1' }]],
];

const reread = ({ client }: { client: QueryClient }, queryKey: QueryKey, error: unknown) =>
  assert.rejects(client.fetchQuery({ queryKey, queryFn: () => Promise.reject(error), retry: false }));

test('a failed reread keeps every saved list for the later openings', async () => {
  const storage = memory();
  const first = await openings(storage, 1);
  for (const [, key, data] of SAVED_LISTS) first.client.setQueryData(key(first.scope), data);
  await first.close();

  for (const epoch of [2, 3]) {
    const later = await openings(storage, epoch);
    for (const [name, key, data] of SAVED_LISTS) {
      assert.deepEqual(later.client.getQueryData(key(later.scope)), data, `${name} on opening ${epoch}`);
      assert.equal(later.client.getQueryState(key(later.scope))?.status, 'success', name);
      const cause: Record<string, unknown> = { code: '', message: 'Error: timeout' };
      cause.request = cause;
      await reread(later, key(later.scope), new DataError('ler', 'Não foi possível carregar.', cause));
    }
    await later.close();
  }
});

test('a list the server no longer lets the member read leaves the disk', async () => {
  for (const cause of [{ code: '42501', message: 'Membership required' }, { code: 'P0001', message: 'club_not_found' }, { status: 403, message: 'Forbidden' }, { code: 'http_403', message: 'Forbidden' }]) {
    const storage = memory();
    const first = await openings(storage, 1);
    const members = keys.members(first.scope, false);
    first.client.setQueryData(members, [{ id: 'bia' }]);
    first.client.setQueryData(keys.game(first.scope, 'g1'), { id: 'g1' });
    await reread(first, members, new DataError('ler membros', 'Não foi possível carregar os membros.', cause));
    await first.close();
    const next = await openings(storage, 2);
    assert.equal(next.client.getQueryData(keys.members(next.scope, false)), undefined, JSON.stringify(cause));
    assert.deepEqual(next.client.getQueryData(keys.game(next.scope, 'g1')), { id: 'g1' });
    await next.close();
  }
});

test('a list refused by a club action also leaves the disk', async () => {
  const storage = memory();
  const first = await openings(storage, 1);
  const meetings = keys.meetings(first.scope, 'club-1');
  first.client.setQueryData(meetings, [{ id: 'm1' }]);
  await reread(first, meetings, clubRpcError({ code: '42501', message: 'Membership required' }, 'Não foi possível carregar os encontros.'));
  await first.close();
  const next = await openings(storage, 2);
  assert.equal(next.client.getQueryData(keys.meetings(next.scope, 'club-1')), undefined);
  await next.close();
});

test('a refused list stays off the disk when the network fails next, until the server answers again', async () => {
  const storage = memory();
  const app = await openings(storage, 1);
  const members = keys.members(app.scope, false);
  const stored = () => storage.getItem(persistedCacheKey('user-1')) ?? '';
  app.client.setQueryData(members, [{ id: 'bia' }], { updatedAt: Date.now() - 1_000 });
  await reread(app, members, new DataError('ler membros', 'Não foi possível carregar os membros.', { code: '42501', message: 'Membership required' }));
  await reread(app, members, new TypeError('Network request failed'));
  app.running.flush();
  await settle();
  assert.doesNotMatch(stored(), /bia/);

  app.client.setQueryData(members, [{ id: 'bia' }, { id: 'caio' }]);
  await reread(app, members, new TypeError('Network request failed'));
  await app.close();
  assert.match(stored(), /caio/);
});

test('a read made outside the hooks reports its failure over an older copy, never over a newer answer', () => {
  const client = new QueryClient();
  const key = keys.clubCycles(session(1), 'club-1');
  const failure = new Error('timeout');
  client.setQueryData(key, NO_CYCLES, { updatedAt: 1_000 });
  failQuery(client, key, failure, 1_000);
  assert.equal(client.getQueryState(key)?.status, 'success');
  failQuery(client, key, failure, 1_001);
  assert.equal(client.getQueryState(key)?.status, 'error');
  assert.deepEqual(client.getQueryData(key), NO_CYCLES);
});

test('a copy kept after a failed reread never reaches another member nor outlives the sign-out', async () => {
  const storage = memory();
  const { queryClient, keeper } = keeperFor(storage);
  const mine = session(1);
  await keeper.start(mine).restored;
  const members = keys.members(mine, false);
  queryClient.setQueryData(members, [{ id: 'bia' }]);
  await reread({ client: queryClient }, members, new Error('Network request failed'));
  keeper.flush();
  await settle();
  assert.match(storage.getItem(persistedCacheKey('user-1')) ?? '', /bia/);

  const other = await openings(storage, 2, 'user-2');
  assert.equal(other.client.getQueryCache().getAll().length, 0);
  await other.close();

  keeper.forget();
  keeper.flush();
  await settle();
  assert.equal(storage.getItem(persistedCacheKey('user-1')), null);
});

test('a club known to have no cycles opens from its saved copy', async () => {
  const storage = memory();
  const first = await openings(storage, 1);
  first.client.setQueryData(keys.clubCycles(first.scope, 'club-1'), NO_CYCLES);
  await first.close();
  const next = await openings(storage, 2);
  const state = next.client.getQueryState(keys.clubCycles(next.scope, 'club-1'));
  assert.deepEqual(state?.data, NO_CYCLES);
  assert.equal(state?.status, 'success');
  assert.equal(state?.isInvalidated, true);
  await next.close();
});

test('the reason a read failed decides the retry even when the message shown to the member hides it', () => {
  const shown = (cause: unknown) => new DataError('ler ciclos', 'Não foi possível carregar os ciclos do clube.', cause);
  assert.equal(shouldRetryQuery(0, shown({ code: '', message: 'Error: timeout' })), false);
  assert.equal(shouldRetryQuery(0, shown({ code: '57014', message: 'canceling statement due to statement timeout' })), false);
  assert.equal(shouldRetryQuery(0, shown({ code: 'http_503', message: 'Unavailable' })), false);
  assert.equal(shouldRetryQuery(0, clubRpcError({ code: '', message: 'Error: timeout' }, 'Não foi possível carregar os encontros.')), false);
  assert.equal(shouldRetryQuery(0, shown(new CfAuthError(0, 'timeout'))), true);
  assert.equal(shouldRetryQuery(1, shown(new CfAuthError(0, 'timeout'))), false);
  assert.equal(shouldRetryQuery(0, shown({ code: 'XX000', message: 'internal error' })), true);
  assert.equal(shouldRetryQuery(1, shown({ code: 'XX000', message: 'internal error' })), false);
  const loop = new Error('unknown') as Error & { cause?: unknown };
  loop.cause = loop;
  assert.equal(shouldRetryQuery(0, loop), true);
});

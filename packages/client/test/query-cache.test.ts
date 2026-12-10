import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { QueryClient } from '@tanstack/react-query';
import { createDataClient } from '@clube-do-jogo/data';
import { keys } from '../src/keys';
import { belongsTo, createQueryClient, isPlainData, PERSISTED_CACHE, persistedCacheKey, persistQueries, persistsQuery, QUERY_TIMES, type CacheStorage } from '../src/query-cache';
import type { ClientSession } from '../src/session';

function session(sessionEpoch: number, userId: string | null = 'user-1', isDemo = false): ClientSession {
  return {
    ready: true,
    userId,
    isDemo,
    sessionEpoch,
    dataClient: createDataClient({ clubId: 'club-1' }),
    supabase: () => null,
    clubSupabase: () => null,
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
  };
}

const saved = () => wait(PERSISTED_CACHE.throttle + 200);

test('the shared client keeps visited data for the session and treats it as fresh for a minute', () => {
  const client = createQueryClient();
  const defaults = client.getDefaultOptions().queries;
  assert.equal(defaults?.staleTime, QUERY_TIMES.staleTime);
  assert.equal(defaults?.gcTime, QUERY_TIMES.gcTime);
  assert.ok(QUERY_TIMES.gcTime >= 10 * QUERY_TIMES.staleTime);
});

test('only plain JSON data is persisted', () => {
  assert.equal(isPlainData({ a: [1, 'b', null, { c: true }] }), true);
  assert.equal(isPlainData(new Map()), false);
  assert.equal(isPlainData({ when: new Date() }), false);
  assert.equal(isPlainData({ missing: undefined }), false);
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

test('account, invite and billing data never reach the disk', () => {
  const s = session(1);
  const client = new QueryClient();
  client.setQueryData(keys.sessions(s), [{ id: 'device' }]);
  client.setQueryData(keys.invites(s, 'club-1'), [{ token: 't' }]);
  client.setQueryData(keys.purchases(s, 'club-1'), []);
  client.setQueryData(keys.game(s, 'g'), { id: 'g', title: 'Hades' });
  const persisted = client.getQueryCache().getAll().filter((query) => persistsQuery(query, s)).map((query) => query.queryKey[0]);
  assert.deepEqual(persisted, ['game']);
});

test('the cache survives a restart and comes back under the new session epoch', async () => {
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
  const second = new QueryClient();
  const restored = persistQueries({ queryClient: second, storage, scope: after, buster: 'build-1' });
  await restored.restored;
  restored.stop();
  assert.deepEqual(second.getQueryData(keys.game(after, 'g1')), { id: 'g1', title: 'Hades' });
  assert.deepEqual(second.getQueryData(keys.cycles(after)), [{ month: '2026-12' }]);
  assert.equal(second.getQueryData(keys.game(before, 'g1')), undefined);
  assert.equal(second.getQueryData(keys.followPeople(after)), undefined);
  assert.equal(second.getQueryData(keys.sessions(after)), undefined);
  assert.ok(second.getQueryState(keys.game(after, 'g1'))?.isInvalidated === false);
});

test('a new build discards the stored cache, and another member never reads it', async () => {
  const storage = memory();
  const s = session(1);
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope: s, buster: 'build-1' });
  await running.restored;
  client.setQueryData(keys.game(s, 'g1'), { id: 'g1' });
  await saved();
  running.stop();

  const other = new QueryClient();
  const otherMember = persistQueries({ queryClient: other, storage, scope: session(2, 'user-2'), buster: 'build-1' });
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

test('stopping before a clear keeps the stored cache', async () => {
  const storage = memory();
  const s = session(1);
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope: s, buster: 'b' });
  await running.restored;
  client.setQueryData(keys.game(s, 'g1'), { id: 'g1' });
  await saved();
  running.stop();
  client.clear();
  await saved();
  const stored = storage.items.get(persistedCacheKey('user-1')) ?? '';
  assert.match(stored, /g1/);
});

test('demo sessions are not persisted', async () => {
  const storage = memory();
  const demo = session(1, 'demo-user', true);
  const client = new QueryClient();
  const running = persistQueries({ queryClient: client, storage, scope: demo, buster: 'b' });
  await running.restored;
  client.setQueryData(keys.game(demo, 'g1'), { id: 'g1' });
  await saved();
  running.stop();
  assert.equal(storage.items.size, 0);
});

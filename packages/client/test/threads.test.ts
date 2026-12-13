import assert from 'node:assert/strict';
import test, { mock, type TestContext } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { onlineManager, QueryObserver, type QueryClient } from '@tanstack/react-query';
import type { ThreadChange } from '@clube-do-jogo/data';
import { emptyThread, type ThreadMessage, type ThreadState } from '@clube-do-jogo/domain';
import { createQueryClient } from '../src/query-cache';
import { followThread, THREAD_QUERY, THREAD_RELOAD_DELAY_MS } from '../src/threads';

const threadKey = ['club', 1, 'ana', 'k1', 'thread', 'club', 't1'] as const;

function thread(count: number): ThreadState {
  return { ...emptyThread(), messages: Array.from({ length: count }, (_, index) => ({ id: `m${index + 1}` }) as ThreadMessage) };
}

function fakeServer() {
  let messages = 0;
  const pending: Array<() => void> = [];
  return {
    pending,
    get messages() {
      return messages;
    },
    post: () => ++messages,
    read: () => {
      const snapshot = messages;
      return new Promise<ThreadState>(resolve => pending.push(() => resolve(thread(snapshot))));
    },
  };
}

function observe(t: TestContext, queryClient: QueryClient, queryFn: () => Promise<ThreadState>) {
  const observer = new QueryObserver<ThreadState, Error>(queryClient, { queryKey: threadKey, queryFn, ...THREAD_QUERY });
  const stop = observer.subscribe(() => undefined);
  t.after(() => {
    stop();
    queryClient.clear();
  });
}

function liveThread(queryClient: QueryClient) {
  let deliver: (change: ThreadChange) => void = () => undefined;
  const stop = followThread({
    queryClient,
    queryKey: threadKey,
    subscribe: (onChange) => {
      deliver = onChange;
      return () => undefined;
    },
    edits: () => 0,
  });
  return { emit: (change: ThreadChange) => deliver(change), stop };
}

const posted: ThreadChange = { eventType: 'INSERT', table: 'club_messages', new: { id: 'm' }, old: {} };

test('reopening a thread ten seconds after leaving it fetches the latest messages at once', async (t) => {
  const queryClient = createQueryClient();
  let reads = 0;
  queryClient.setQueryData(threadKey, thread(1), { updatedAt: Date.now() - 10_000 });
  observe(t, queryClient, async () => thread(++reads + 1));
  await settle();
  assert.equal(reads, 1);
  assert.equal(queryClient.getQueryData<ThreadState>(threadKey)?.messages.length, 2);
});

test('live refreshes never overlap, so a slow older answer cannot replace a newer one', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const queryClient = createQueryClient();
  const server = fakeServer();
  observe(t, queryClient, server.read);
  server.pending.shift()?.();
  await settle();
  const live = liveThread(queryClient);
  t.after(live.stop);

  server.post();
  live.emit(posted);
  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  assert.equal(server.pending.length, 1);

  server.post();
  live.emit(posted);
  server.post();
  live.emit(posted);
  mock.timers.tick(THREAD_RELOAD_DELAY_MS * 4);
  assert.equal(server.pending.length, 1);

  while (server.pending.length) {
    server.pending.pop()?.();
    await settle();
    mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  }
  assert.equal(queryClient.getQueryData<ThreadState>(threadKey)?.messages.length, server.messages);
  assert.equal(server.messages, 3);
});

test('coming back online refetches an open thread at once while other recent data waits', async (t) => {
  t.after(() => onlineManager.setOnline(true));
  const queryClient = createQueryClient();
  let threadReads = 0;
  let otherReads = 0;
  queryClient.setQueryData(['other'], 'cached', { updatedAt: Date.now() - 60_000 });
  const other = new QueryObserver(queryClient, { queryKey: ['other'], queryFn: async () => String(++otherReads), refetchOnMount: false });
  const stopOther = other.subscribe(() => undefined);
  t.after(stopOther);
  observe(t, queryClient, async () => thread(++threadReads));
  queryClient.mount();
  t.after(() => queryClient.unmount());
  await settle();
  const threadBefore = threadReads;
  queryClient.setQueryData(threadKey, thread(1), { updatedAt: Date.now() - 60_000 });

  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();

  assert.equal(threadReads, threadBefore + 1);
  assert.equal(otherReads, 0);
});

test('a reaction removed with only its own id in the event still refreshes the thread', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const queryClient = createQueryClient();
  let reads = 0;
  observe(t, queryClient, async () => thread(++reads));
  await settle();
  const live = liveThread(queryClient);
  t.after(live.stop);

  live.emit({ eventType: 'DELETE', table: 'club_message_reactions', new: {}, old: { id: 'r1', message_id: 'other-thread' } });
  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  await settle();
  assert.equal(reads, 1);

  live.emit({ eventType: 'DELETE', table: 'club_message_reactions', new: {}, old: { id: 'r2' } });
  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  await settle();
  assert.equal(reads, 2);
});

test('an event arriving during a slow initial load triggers one follow-up fetch once that load settles', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const queryClient = createQueryClient();
  const server = fakeServer();
  server.post();
  observe(t, queryClient, server.read);
  const live = liveThread(queryClient);
  t.after(live.stop);
  assert.equal(server.pending.length, 1);

  server.post();
  live.emit(posted);
  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  await settle();
  assert.equal(server.pending.length, 1);

  server.pending.shift()?.();
  await settle();
  assert.equal(queryClient.getQueryData<ThreadState>(threadKey)?.messages.length, 1);

  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  await settle();
  assert.equal(server.pending.length, 1);
  server.pending.shift()?.();
  await settle();
  assert.equal(queryClient.getQueryData<ThreadState>(threadKey)?.messages.length, 2);
});

test('a failed live refetch does not jam future refreshes', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const queryClient = createQueryClient();
  let reads = 0;
  observe(t, queryClient, async () => thread(++reads));
  await settle();
  const live = liveThread(queryClient);
  t.after(live.stop);

  const original = queryClient.refetchQueries.bind(queryClient);
  let failOnce = true;
  queryClient.refetchQueries = ((...args: Parameters<typeof original>) => {
    if (failOnce) {
      failOnce = false;
      return Promise.reject(new Error('boom'));
    }
    return original(...args);
  }) as typeof queryClient.refetchQueries;

  live.emit(posted);
  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  await settle();
  assert.equal(reads, 1);

  live.emit(posted);
  mock.timers.tick(THREAD_RELOAD_DELAY_MS);
  await settle();
  assert.equal(reads, 2);
});

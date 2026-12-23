import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { onlineManager, QueryObserver, type QueryClient } from '@tanstack/react-query';
import { emptyThread, type ThreadMessage, type ThreadState } from '@clube-do-jogo/domain';
import { createQueryClient } from '../src/query-cache';
import { THREAD_QUERY } from '../src/threads';

const threadKey = ['club', 1, 'ana', 'k1', 'thread', 'club', 't1'] as const;

function thread(count: number): ThreadState {
  return { ...emptyThread(), messages: Array.from({ length: count }, (_, index) => ({ id: `m${index + 1}` }) as ThreadMessage) };
}

function observe(t: TestContext, queryClient: QueryClient, queryFn: () => Promise<ThreadState>) {
  const observer = new QueryObserver<ThreadState, Error>(queryClient, { queryKey: threadKey, queryFn, ...THREAD_QUERY });
  const stop = observer.subscribe(() => undefined);
  t.after(() => {
    stop();
    queryClient.clear();
  });
}

test('reopening a thread ten seconds after leaving it fetches the latest messages at once', async (t) => {
  const queryClient = createQueryClient();
  let reads = 0;
  queryClient.setQueryData(threadKey, thread(1), { updatedAt: Date.now() - 10_000 });
  observe(t, queryClient, async () => thread(++reads + 1));
  await settle();
  assert.equal(reads, 1);
  assert.equal(queryClient.getQueryData<ThreadState>(threadKey)?.messages.length, 2);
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

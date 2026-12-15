import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { environmentManager, focusManager, isServer, QueryObserver, type QueryClient } from '@tanstack/react-query';
import { createCfDataPort, createSupabaseDataPort, type ChangeListener, type DataPort, type DataSupabaseClient, type RealtimePort } from '@clube-do-jogo/data';
import { keys } from '../src/keys';
import { createNotificationsReconciler, LIVE_REFRESH_DEBOUNCE_MS, retainNotificationsLive, subscribeNotificationsLive, unreadRefetchInterval } from '../src/notifications';
import { createQueryClient } from '../src/query-cache';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SUSPEND_AFTER = 5 * MINUTE;

const neon = createCfDataPort({ apiBaseUrl: 'https://api.test', postgrestUrl: 'https://db.test/rest/v1', platform: 'web' });
const supabase = createSupabaseDataPort({} as DataSupabaseClient);

let epoch = 100;

async function openTab(backend: DataPort) {
  epoch += 1;
  const scope = { userId: 'ana', isDemo: false, sessionEpoch: epoch };
  const id = `${epoch}:ana`;
  const client: QueryClient = createQueryClient();
  const reads: number[] = [];
  const startedAt = Date.now();
  let listener!: ChangeListener;
  const port: RealtimePort = {
    watch: (_bindings, next) => {
      listener = next;
      return () => undefined;
    },
  };
  let unread = 0;
  let fails = false;
  const options = () => ({
    queryKey: keys.notificationSummary(scope),
    queryFn: async () => {
      reads.push(Date.now() - startedAt);
      if (fails) throw Object.assign(new Error('down'), { status: 400 });
      return { total: unread, clubs: {} };
    },
    retry: false,
    refetchInterval: unreadRefetchInterval(id, backend),
  });
  const observer = new QueryObserver(client, options());
  const stopObserving = observer.subscribe(() => undefined);
  const stopListening = subscribeNotificationsLive(() => observer.setOptions(options()));
  const release = retainNotificationsLive(id, port, 'ana', createNotificationsReconciler(client, scope));
  await pass(20, 10);
  return {
    reads,
    total: () => observer.getCurrentResult().data?.total,
    receive: (count: number) => {
      unread = count;
    },
    failing: (value: boolean) => {
      fails = value;
    },
    status: (status: string) => listener.onStatus?.(status),
    change: () => listener.onChange({} as never),
    rerender: () => observer.setOptions(options()),
    close() {
      release();
      stopListening();
      stopObserving();
      client.clear();
    },
  };
}

async function pass(ms: number, step = MINUTE) {
  for (let left = ms; left > 0; left -= step) {
    mock.timers.tick(Math.min(step, left));
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
  }
}

const gaps = (reads: readonly number[]) => reads.slice(1).map((at, index) => at - reads[index]);

describe('the unread count of a tab left open', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-15T12:00:00Z') });
    focusManager.setFocused(true);
    environmentManager.setIsServer(() => false);
  });
  afterEach(() => {
    focusManager.setFocused(undefined);
    environmentManager.setIsServer(() => isServer);
    mock.timers.reset();
  });

  it('reads once and never again while the socket is live, in a visible tab and in a hidden one', async () => {
    const tab = await openTab(neon);
    tab.status('SUBSCRIBED');
    await pass(LIVE_REFRESH_DEBOUNCE_MS + 10, 10);
    const settled = tab.reads.length;
    await pass(12 * HOUR);
    focusManager.setFocused(false);
    await pass(12 * HOUR);
    assert.equal(tab.reads.length, settled);
    assert.ok(settled <= 2);
    tab.close();
  });

  it('shows a new notification from a live socket, and what it missed as soon as a dropped one is back', async () => {
    const tab = await openTab(neon);
    tab.status('SUBSCRIBED');
    await pass(1000, 10);
    tab.receive(1);
    tab.change();
    await pass(LIVE_REFRESH_DEBOUNCE_MS + 10, 10);
    assert.equal(tab.total(), 1);
    tab.status('CLOSED');
    tab.receive(4);
    await pass(2 * MINUTE);
    assert.equal(tab.total(), 1);
    tab.status('SUBSCRIBED');
    await pass(LIVE_REFRESH_DEBOUNCE_MS + 10, 10);
    assert.equal(tab.total(), 4);
    tab.close();
  });

  it('backs off from ten minutes to an hour while the socket stays down, and starts over at the next drop', async () => {
    const tab = await openTab(neon);
    tab.status('SUBSCRIBED');
    await pass(MINUTE);
    tab.status('CLOSED');
    const down = tab.reads.length;
    tab.receive(2);
    await pass(10 * MINUTE);
    assert.equal(tab.total(), 2);
    await pass(5 * HOUR);
    const minutes = gaps(tab.reads.slice(down)).map((gap) => Math.round(gap / MINUTE));
    assert.deepEqual(minutes, [10, 20, 40, 60, 60, 60]);
    tab.status('SUBSCRIBED');
    await pass(MINUTE);
    tab.status('CLOSED');
    const again = tab.reads.length;
    await pass(10 * MINUTE);
    assert.equal(tab.reads.length, again + 1);
    tab.close();
  });

  it('lets the database suspend between any two reads of a tab that never connects', async () => {
    const tab = await openTab(neon);
    await pass(24 * HOUR);
    assert.ok(Math.min(...gaps(tab.reads)) > SUSPEND_AFTER);
    assert.ok(tab.reads.length <= 28, `${tab.reads.length} reads`);
    tab.close();
  });

  it('keeps its schedule when the screen renders again and when a read fails', async () => {
    const tab = await openTab(neon);
    tab.failing(true);
    for (let i = 0; i < 10; i += 1) {
      tab.rerender();
      await pass(MINUTE);
    }
    assert.equal(tab.reads.length, 2);
    await pass(3 * HOUR);
    assert.ok(tab.reads.length <= 7, `${tab.reads.length} reads`);
    tab.close();
  });

  it('keeps the five-minute poll on Supabase', async () => {
    const tab = await openTab(supabase);
    await pass(HOUR);
    assert.deepEqual(new Set(gaps(tab.reads).map((gap) => Math.round(gap / MINUTE))), new Set([5]));
    assert.equal(tab.reads.length, 13);
    tab.status('SUBSCRIBED');
    await pass(MINUTE);
    const live = tab.reads.length;
    await pass(HOUR);
    assert.equal(tab.reads.length, live);
    tab.close();
  });
});

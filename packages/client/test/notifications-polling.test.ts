import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { QueryObserver } from '@tanstack/react-query';
import { createSupabaseDataPort, type ChangeBinding, type ChangeListener, type DataSupabaseClient, type RealtimePort } from '@clube-do-jogo/data';
import { keys } from '../src/keys';
import {
  createNotificationsReconciler,
  isNotificationsLive,
  LIVE_REFRESH_DEBOUNCE_MS,
  notificationsLiveId,
  retainNotificationsLive,
  subscribeNotificationsLive,
  UNREAD_POLL_MS,
  unreadSummaryRefetchInterval,
} from '../src/notifications';
import { createQueryClient } from '../src/query-cache';

function fakePort() {
  const watches: Array<{ bindings: readonly ChangeBinding[]; listener: ChangeListener; stopped: boolean }> = [];
  const port: RealtimePort = {
    watch(bindings, listener) {
      const watch = { bindings, listener, stopped: false };
      watches.push(watch);
      return () => {
        watch.stopped = true;
      };
    },
  };
  return { port, watches, status: (status: string) => watches.at(-1)?.listener.onStatus?.(status), change: () => watches.at(-1)?.listener.onChange({} as never) };
}

describe('unread summary polling', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
  afterEach(() => mock.timers.reset());

  it('polls every 5 minutes only while live notifications are not connected', () => {
    assert.equal(UNREAD_POLL_MS, 300_000);
    assert.equal(unreadSummaryRefetchInterval(false), 300_000);
    assert.equal(unreadSummaryRefetchInterval(true), false);
  });

  it('turns polling off on SUBSCRIBED and back on when the socket closes or fails', () => {
    const id = notificationsLiveId({ sessionEpoch: 1, userId: 'ana' });
    const { port, watches, status } = fakePort();
    let notified = 0;
    const unsubscribe = subscribeNotificationsLive(() => {
      notified += 1;
    });
    const release = retainNotificationsLive(id, port, 'ana', () => undefined);
    assert.deepEqual(watches[0].bindings, [{ event: '*', table: 'user_notifications', filter: 'user_id=eq.ana' }]);
    assert.equal(unreadSummaryRefetchInterval(isNotificationsLive(id)), 300_000);
    status('SUBSCRIBED');
    assert.equal(unreadSummaryRefetchInterval(isNotificationsLive(id)), false);
    status('CLOSED');
    assert.equal(unreadSummaryRefetchInterval(isNotificationsLive(id)), 300_000);
    status('SUBSCRIBED');
    status('CHANNEL_ERROR');
    assert.equal(isNotificationsLive(id), false);
    status('TIMED_OUT');
    assert.equal(notified, 4);
    release();
    unsubscribe();
  });

  it('reconciles once on the first SUBSCRIBED and again after drops, coalescing nearby changes and ignoring duplicate SUBSCRIBED', () => {
    const id = notificationsLiveId({ sessionEpoch: 2, userId: 'ana' });
    const { port, status, change } = fakePort();
    let refreshed = 0;
    const release = retainNotificationsLive(id, port, 'ana', () => {
      refreshed += 1;
    });
    status('SUBSCRIBED');
    change();
    mock.timers.tick(LIVE_REFRESH_DEBOUNCE_MS - 1);
    assert.equal(refreshed, 0);
    mock.timers.tick(1);
    assert.equal(refreshed, 1);
    status('SUBSCRIBED');
    mock.timers.tick(LIVE_REFRESH_DEBOUNCE_MS);
    assert.equal(refreshed, 1);
    status('CLOSED');
    status('CHANNEL_ERROR');
    status('SUBSCRIBED');
    change();
    mock.timers.tick(LIVE_REFRESH_DEBOUNCE_MS - 1);
    assert.equal(refreshed, 1);
    mock.timers.tick(1);
    assert.equal(refreshed, 2);
    release();
  });

  it('reconciles a stale unread summary created while an initial fetch was in flight before SUBSCRIBED', async () => {
    mock.timers.reset();
    const client = createQueryClient();
    const scope = { userId: 'ana', isDemo: false, sessionEpoch: 9 };
    const id = notificationsLiveId(scope);
    const { port, status } = fakePort();
    let stored = 0;
    let reads = 0;
    let releaseFirst = () => undefined;
    const firstStarted = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let allowFirst = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      allowFirst = resolve;
    });
    const observer = new QueryObserver(client, {
      queryKey: keys.notificationSummary(scope),
      queryFn: async () => {
        reads += 1;
        if (reads === 1) {
          const snapshot = stored;
          releaseFirst();
          await firstGate;
          return { total: snapshot, clubs: {} };
        }
        return { total: stored, clubs: {} };
      },
    });
    const unsub = observer.subscribe(() => undefined);
    let active = true;
    const release = retainNotificationsLive(id, port, 'ana', createNotificationsReconciler(client, scope, () => active));
    await firstStarted;
    stored = 1;
    status('SUBSCRIBED');
    await new Promise((resolve) => setTimeout(resolve, LIVE_REFRESH_DEBOUNCE_MS + 30));
    allowFirst();
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(observer.getCurrentResult().data?.total, 1);
    assert.equal(reads, 2);
    active = false;
    release();
    unsub();
    client.clear();
  });

  it('ignores abandoned inactive fetches so leaving a notifications or requests screen never loops summary reads', async () => {
    mock.timers.reset();
    for (const kind of ['list', 'requests'] as const) {
      const client = createQueryClient();
      const scope = { userId: 'ana', isDemo: false, sessionEpoch: kind === 'list' ? 10 : 11 };
      const id = notificationsLiveId(scope);
      const { port, status } = fakePort();
      let summaryReads = 0;
      let started = () => undefined;
      const listStarted = new Promise<void>((resolve) => {
        started = resolve;
      });
      let releaseList = () => undefined;
      const listGate = new Promise<void>((resolve) => {
        releaseList = resolve;
      });
      const summary = new QueryObserver(client, {
        queryKey: keys.notificationSummary(scope),
        queryFn: async () => {
          summaryReads += 1;
          await new Promise((resolve) => setTimeout(resolve, 20));
          return { total: 1, clubs: {} };
        },
      });
      const offSummary = summary.subscribe(() => undefined);
      const reconciler = createNotificationsReconciler(client, scope, () => isNotificationsLive(id));
      const shell = retainNotificationsLive(id, port, 'ana', reconciler);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(summaryReads, 1);

      const page = retainNotificationsLive(id, port, 'ana', reconciler);
      const detail = new QueryObserver(client, {
        queryKey: kind === 'requests' ? keys.followRequests(scope) : keys.notificationList(scope),
        staleTime: 0,
        queryFn: async () => {
          started();
          await listGate;
          return [];
        },
      });
      const offDetail = detail.subscribe(() => undefined);
      await listStarted;
      status('SUBSCRIBED');
      offDetail();
      page();
      await new Promise((resolve) => setTimeout(resolve, LIVE_REFRESH_DEBOUNCE_MS + 180));
      releaseList();
      await new Promise((resolve) => setTimeout(resolve, 80));
      assert.equal(summaryReads, 2, kind);
      offSummary();
      shell();
      client.clear();
    }
  });

  it('catches up when the first SUBSCRIBED follows a failed attempt', () => {
    const id = notificationsLiveId({ sessionEpoch: 3, userId: 'ana' });
    const { port, status } = fakePort();
    let refreshed = 0;
    const release = retainNotificationsLive(id, port, 'ana', () => {
      refreshed += 1;
    });
    status('CHANNEL_ERROR');
    status('SUBSCRIBED');
    mock.timers.tick(LIVE_REFRESH_DEBOUNCE_MS);
    assert.equal(refreshed, 1);
    release();
  });

  it('shares one watch per session and user, and resets when the last one unmounts', () => {
    const id = notificationsLiveId({ sessionEpoch: 4, userId: 'ana' });
    const { port, watches, status } = fakePort();
    let refreshed = 0;
    const first = retainNotificationsLive(id, port, 'ana', () => {
      refreshed += 1;
    });
    const second = retainNotificationsLive(id, port, 'ana', () => undefined);
    assert.equal(watches.length, 1);
    status('SUBSCRIBED');
    first();
    assert.equal(watches[0].stopped, false);
    assert.equal(isNotificationsLive(id), true);
    second();
    assert.equal(watches[0].stopped, true);
    assert.equal(isNotificationsLive(id), false);
    watches[0].listener.onStatus?.('SUBSCRIBED');
    watches[0].listener.onChange({} as never);
    mock.timers.tick(LIVE_REFRESH_DEBOUNCE_MS);
    assert.equal(isNotificationsLive(id), false);
    assert.equal(refreshed, 0);
    second();
    const again = retainNotificationsLive(id, port, 'ana', () => undefined);
    assert.equal(watches.length, 2);
    assert.equal(isNotificationsLive(id), false);
    again();
  });

  it('keeps sessions apart: a new epoch or user starts disconnected and polling', () => {
    const before = notificationsLiveId({ sessionEpoch: 5, userId: 'ana' });
    const after = notificationsLiveId({ sessionEpoch: 6, userId: 'ana' });
    const other = notificationsLiveId({ sessionEpoch: 5, userId: 'bia' });
    const { port, status } = fakePort();
    const release = retainNotificationsLive(before, port, 'ana', () => undefined);
    status('SUBSCRIBED');
    assert.equal(isNotificationsLive(before), true);
    assert.equal(isNotificationsLive(after), false);
    assert.equal(isNotificationsLive(other), false);
    release();
    assert.equal(notificationsLiveId({ sessionEpoch: 7, userId: null }), '7:');
  });

  it('works with the Supabase realtime port, which reports SUBSCRIBED and CLOSED itself', () => {
    let report: (status: string) => void = () => undefined;
    const channel = {
      on: () => channel,
      subscribe: (callback: (status: string) => void) => {
        report = callback;
        return channel;
      },
    };
    const supabase = { realtime: { channel: () => channel, removeChannel: async () => 'ok' } } as unknown as DataSupabaseClient;
    const id = notificationsLiveId({ sessionEpoch: 8, userId: 'ana' });
    const release = retainNotificationsLive(id, createSupabaseDataPort(supabase), 'ana', () => undefined);
    report('SUBSCRIBED');
    assert.equal(unreadSummaryRefetchInterval(isNotificationsLive(id)), false);
    report('CLOSED');
    assert.equal(unreadSummaryRefetchInterval(isNotificationsLive(id)), 300_000);
    release();
  });
});

import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { CHANNEL_RELEASE_MS, CHANNEL_REOPEN_MS, watchChanges, type ChangeBinding, type TableChange } from './realtime';
import type { DataSupabaseClient } from './supabase';

class FakeChannel {
  readonly bindings: Array<{ table: string; filter?: string; deliver: (change: TableChange) => void }> = [];
  private status?: (status: string) => void;

  constructor(readonly topic: string) {}

  on(_type: string, binding: { table: string; filter?: string }, deliver: (change: TableChange) => void) {
    this.bindings.push({ ...binding, deliver });
    return this;
  }

  subscribe(status: (status: string) => void) {
    this.status = status;
    return this;
  }

  report(status: string) {
    this.status?.(status);
  }

  emit(table: string, row: Record<string, unknown>) {
    const change = { eventType: 'INSERT', table, schema: 'public', commit_timestamp: '', errors: [], new: row, old: {} } as TableChange;
    for (const binding of this.bindings) if (binding.table === table) binding.deliver(change);
  }
}

function fakeRealtime() {
  const opened: FakeChannel[] = [];
  const removed: FakeChannel[] = [];
  const realtime = {
    channel: (topic: string) => {
      const channel = new FakeChannel(topic);
      opened.push(channel);
      return channel;
    },
    removeChannel: async (channel: FakeChannel) => {
      removed.push(channel);
      return 'ok';
    },
  };
  const supabase = { realtime } as unknown as DataSupabaseClient;
  return { supabase, opened, removed };
}

const notifications: ChangeBinding[] = [{ event: '*', table: 'user_notifications', filter: 'user_id=eq.ana' }];

test('subscribers of the same changes share one channel', () => {
  const { supabase, opened } = fakeRealtime();
  const first: string[] = [];
  const second: string[] = [];
  watchChanges(supabase, notifications, { onChange: change => first.push(String(change.new.id)) });
  watchChanges(supabase, [...notifications], { onChange: change => second.push(String(change.new.id)) });
  assert.equal(opened.length, 1);
  opened[0].emit('user_notifications', { id: 'n1' });
  assert.deepEqual(first, ['n1']);
  assert.deepEqual(second, ['n1']);
});

test('different filters open different channels', () => {
  const { supabase, opened } = fakeRealtime();
  watchChanges(supabase, notifications, { onChange: () => undefined });
  watchChanges(supabase, [{ event: '*', table: 'user_notifications', filter: 'user_id=eq.bia' }], { onChange: () => undefined });
  assert.equal(opened.length, 2);
  assert.notEqual(opened[0].topic, opened[1].topic);
});

test('the channel closes only after the last subscriber leaves and the grace period passes', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened, removed } = fakeRealtime();
    const stopFirst = watchChanges(supabase, notifications, { onChange: () => undefined });
    const stopSecond = watchChanges(supabase, notifications, { onChange: () => undefined });
    stopFirst();
    stopFirst();
    mock.timers.tick(CHANNEL_RELEASE_MS);
    assert.deepEqual(removed, []);
    stopSecond();
    mock.timers.tick(CHANNEL_RELEASE_MS - 1);
    assert.deepEqual(removed, []);
    mock.timers.tick(1);
    assert.deepEqual(removed, [opened[0]]);
    watchChanges(supabase, notifications, { onChange: () => undefined });
    assert.equal(opened.length, 2);
  } finally {
    mock.timers.reset();
  }
});

test('a subscriber that returns within the grace period keeps the same channel', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened, removed } = fakeRealtime();
    watchChanges(supabase, notifications, { onChange: () => undefined })();
    mock.timers.tick(CHANNEL_RELEASE_MS / 2);
    watchChanges(supabase, notifications, { onChange: () => undefined });
    mock.timers.tick(CHANNEL_RELEASE_MS * 2);
    assert.equal(opened.length, 1);
    assert.deepEqual(removed, []);
  } finally {
    mock.timers.reset();
  }
});

test('late subscribers learn the current status', () => {
  const { supabase, opened } = fakeRealtime();
  watchChanges(supabase, notifications, { onChange: () => undefined });
  opened[0].report('SUBSCRIBED');
  const statuses: string[] = [];
  watchChanges(supabase, notifications, { onChange: () => undefined, onStatus: status => statuses.push(status) });
  assert.deepEqual(statuses, ['SUBSCRIBED']);
});

test('a channel that closes with nobody listening is opened fresh by the next subscriber', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened } = fakeRealtime();
    watchChanges(supabase, notifications, { onChange: () => undefined })();
    opened[0].report('CLOSED');
    watchChanges(supabase, notifications, { onChange: () => undefined });
    assert.equal(opened.length, 2);
  } finally {
    mock.timers.reset();
  }
});

test('a channel the server closes under active subscribers reopens and keeps delivering to them', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened } = fakeRealtime();
    const first: string[] = [];
    const second: string[] = [];
    watchChanges(supabase, notifications, { onChange: change => first.push(String(change.new.id)) });
    watchChanges(supabase, notifications, { onChange: change => second.push(String(change.new.id)) });
    opened[0].report('SUBSCRIBED');
    opened[0].report('CLOSED');
    mock.timers.tick(CHANNEL_REOPEN_MS[0] - 1);
    assert.equal(opened.length, 1);
    mock.timers.tick(1);
    assert.equal(opened.length, 2);
    assert.notEqual(opened[1].topic, opened[0].topic);
    opened[1].emit('user_notifications', { id: 'n1' });
    assert.deepEqual(first, ['n1']);
    assert.deepEqual(second, ['n1']);
    const late: string[] = [];
    watchChanges(supabase, notifications, { onChange: change => late.push(String(change.new.id)) });
    assert.equal(opened.length, 2);
    opened[1].emit('user_notifications', { id: 'n2' });
    assert.deepEqual(late, ['n2']);
  } finally {
    mock.timers.reset();
  }
});

test('a channel that keeps closing backs off and stops retrying once its subscribers leave', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened } = fakeRealtime();
    const stop = watchChanges(supabase, notifications, { onChange: () => undefined });
    opened[0].report('CLOSED');
    mock.timers.tick(CHANNEL_REOPEN_MS[0]);
    opened[1].report('CLOSED');
    mock.timers.tick(CHANNEL_REOPEN_MS[1] - 1);
    assert.equal(opened.length, 2);
    mock.timers.tick(1);
    assert.equal(opened.length, 3);
    opened[2].report('CLOSED');
    stop();
    mock.timers.tick(CHANNEL_REOPEN_MS[2] + CHANNEL_RELEASE_MS);
    assert.equal(opened.length, 3);
  } finally {
    mock.timers.reset();
  }
});

test('closing our own released channel does not reopen it', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened, removed } = fakeRealtime();
    watchChanges(supabase, notifications, { onChange: () => undefined })();
    mock.timers.tick(CHANNEL_RELEASE_MS);
    assert.deepEqual(removed, [opened[0]]);
    opened[0].report('CLOSED');
    mock.timers.tick(CHANNEL_REOPEN_MS[CHANNEL_REOPEN_MS.length - 1]);
    assert.equal(opened.length, 1);
  } finally {
    mock.timers.reset();
  }
});

test('leaving during reopen backoff and remounting afterward opens a live channel', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened, removed } = fakeRealtime();
    const stop = watchChanges(supabase, notifications, { onChange: () => undefined });
    opened[0].report('SUBSCRIBED');
    opened[0].report('CLOSED');
    assert.deepEqual(removed, [opened[0]]);
    mock.timers.tick(700);
    stop();
    mock.timers.tick(400);
    assert.equal(opened.length, 1);
    const seen: string[] = [];
    watchChanges(supabase, notifications, { onChange: change => seen.push(String(change.new.id)) });
    assert.equal(opened.length, 2);
    opened[1].emit('user_notifications', { id: 'n3' });
    assert.deepEqual(seen, ['n3']);
  } finally {
    mock.timers.reset();
  }
});

test('late callbacks from a replaced channel cannot disrupt or duplicate the active replacement', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { supabase, opened } = fakeRealtime();
    const seen: string[] = [];
    const statuses: string[] = [];
    watchChanges(supabase, notifications, {
      onChange: change => seen.push(String(change.new.id)),
      onStatus: status => statuses.push(status),
    });
    opened[0].report('CLOSED');
    mock.timers.tick(CHANNEL_REOPEN_MS[0]);
    assert.equal(opened.length, 2);
    opened[1].report('SUBSCRIBED');
    opened[0].report('CLOSED');
    opened[0].emit('user_notifications', { id: 'stale' });
    mock.timers.tick(CHANNEL_REOPEN_MS[1]);
    assert.equal(opened.length, 2);
    assert.deepEqual(seen, []);
    assert.deepEqual(statuses, ['CLOSED', 'SUBSCRIBED']);
  } finally {
    mock.timers.reset();
  }
});

test('real Supabase RealtimeClient tears down a channel closed before join ack with no zombie rejoins', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  type Frame = [string | null, string | null, string, string, Record<string, unknown>];
  const sent: Frame[] = [];
  const sockets: FakeSocket[] = [];
  class FakeSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readyState = FakeSocket.CONNECTING;
    binaryType = 'arraybuffer';
    onopen: (() => void) | null = null;
    onclose: ((event: { code: number; reason: string }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    constructor() {
      sockets.push(this);
      setTimeout(() => {
        this.readyState = FakeSocket.OPEN;
        this.onopen?.();
      }, 0);
    }
    send(raw: string) {
      sent.push(JSON.parse(raw) as Frame);
    }
    close() {
      this.readyState = FakeSocket.CLOSED;
      this.onclose?.({ code: 1000, reason: '' });
    }
    receive(frame: Frame) {
      this.onmessage?.({ data: JSON.stringify(frame) });
    }
  }
  const client = createClient('https://example.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { transport: FakeSocket as unknown as typeof WebSocket },
  });
  try {
    const statuses: string[] = [];
    const stop = watchChanges(client as unknown as DataSupabaseClient, notifications, {
      onChange: () => undefined,
      onStatus: status => statuses.push(status),
    });
    mock.timers.tick(10);
    await Promise.resolve();
    const firstJoin = sent.find(frame => frame[3] === 'phx_join');
    assert.ok(firstJoin);
    const [firstJoinRef, , firstTopic] = firstJoin;

    sockets[0].receive([firstJoinRef, null, firstTopic, 'phx_close', {}]);
    await Promise.resolve();
    assert.deepEqual(statuses, ['CLOSED']);

    mock.timers.tick(CHANNEL_REOPEN_MS[0] + 10);
    await Promise.resolve();
    const joinsAfterReopen = sent.filter(frame => frame[3] === 'phx_join');
    assert.equal(joinsAfterReopen.length, 2);
    const [secondJoinRef, secondRef, secondTopic] = joinsAfterReopen[1];
    assert.notEqual(secondTopic, firstTopic);

    sockets[0].receive([
      secondJoinRef,
      secondRef,
      secondTopic,
      'phx_reply',
      { status: 'ok', response: { postgres_changes: [{ id: 1, event: '*', schema: 'public', table: 'user_notifications', filter: 'user_id=eq.ana' }] } },
    ]);
    await Promise.resolve();
    assert.deepEqual(statuses, ['CLOSED', 'SUBSCRIBED']);

    mock.timers.tick(25_000);
    await Promise.resolve();
    assert.equal(
      sent.filter(frame => frame[3] === 'phx_join' && frame[2] === firstTopic).length,
      1,
      'the closed first channel must never send a zombie phx_join',
    );

    stop();
    mock.timers.tick(CHANNEL_RELEASE_MS + 10);
    await Promise.resolve();
    const leaveFrame = sent.find(frame => frame[3] === 'phx_leave' && frame[2] === secondTopic);
    if (leaveFrame) {
      sockets[0].receive([secondJoinRef, leaveFrame[1], secondTopic, 'phx_reply', { status: 'ok', response: {} }]);
    }
    await Promise.resolve();
    mock.timers.tick(25_000);
    await Promise.resolve();
    assert.equal(client.realtime.getChannels().length, 0);
  } finally {
    await client.realtime.disconnect();
    mock.timers.reset();
  }
});

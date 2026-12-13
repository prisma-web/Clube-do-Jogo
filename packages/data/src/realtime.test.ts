import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { CHANNEL_RELEASE_MS, watchChanges, type ChangeBinding, type TableChange } from './realtime';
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

test('late subscribers learn the current status and a closed channel is reopened', () => {
  const { supabase, opened } = fakeRealtime();
  watchChanges(supabase, notifications, { onChange: () => undefined });
  opened[0].report('SUBSCRIBED');
  const statuses: string[] = [];
  watchChanges(supabase, notifications, { onChange: () => undefined, onStatus: status => statuses.push(status) });
  assert.deepEqual(statuses, ['SUBSCRIBED']);
  opened[0].report('CLOSED');
  watchChanges(supabase, notifications, { onChange: () => undefined });
  assert.equal(opened.length, 2);
});

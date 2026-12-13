import assert from 'node:assert/strict';
import test from 'node:test';
import { createDataClient, DataError } from './index';
import { createSupabaseDataPort, type AuthPort, type DataPort, type RealtimePort } from './port';
import type { ChangeBinding, ChangeListener, TableChange } from './realtime';
import type { DataSupabaseClient } from './supabase';

const clubId = '00000000-0000-4000-8000-0000000000c1';

function recordingRealtime() {
  const watched: Array<{ bindings: readonly ChangeBinding[]; listener: ChangeListener; stopped: boolean }> = [];
  const realtime: RealtimePort = {
    watch(bindings, listener) {
      const entry = { bindings, listener, stopped: false };
      watched.push(entry);
      return () => {
        entry.stopped = true;
      };
    },
  };
  return { realtime, watched };
}

function fixedAuth(userId: string | null): AuthPort {
  return {
    session: async () => (userId ? { userId, accessToken: 'token', expiresAt: null } : null),
    verifiedUserId: async () => userId,
    onChange: () => () => undefined,
    signOut: async () => undefined,
  };
}

function fakeRealtimeClient() {
  const channels: Array<{ topic: string; deliver: Array<(change: TableChange) => void> }> = [];
  const realtime = {
    channel(topic: string) {
      const entry = { topic, deliver: [] as Array<(change: TableChange) => void> };
      channels.push(entry);
      const channel = {
        on(_type: string, _binding: unknown, deliver: (change: TableChange) => void) {
          entry.deliver.push(deliver);
          return channel;
        },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: async () => 'ok',
  };
  return { supabase: { realtime } as unknown as DataSupabaseClient, channels };
}

test('the Supabase adapter is one port per client, with the client as its database', () => {
  const { supabase } = fakeRealtimeClient();
  const port = createSupabaseDataPort(supabase);
  assert.equal(createSupabaseDataPort(supabase), port);
  assert.equal(port.database, supabase);
  assert.notEqual(createSupabaseDataPort(fakeRealtimeClient().supabase), port);
});

test('the Supabase realtime adapter shares one channel per set of changes', () => {
  const { supabase, channels } = fakeRealtimeClient();
  const { realtime } = createSupabaseDataPort(supabase);
  const seen: unknown[] = [];
  const bindings: ChangeBinding[] = [{ event: '*', table: 'club_meetings', filter: `club_id=eq.${clubId}` }];
  const stopFirst = realtime.watch(bindings, { onChange: change => seen.push(change.new) });
  const stopSecond = realtime.watch([...bindings], { onChange: change => seen.push(change.new) });
  assert.equal(channels.length, 1);
  channels[0].deliver[0]({ eventType: 'INSERT', new: { id: 'm1' }, old: {} } as TableChange);
  assert.deepEqual(seen, [{ id: 'm1' }, { id: 'm1' }]);
  stopFirst();
  stopSecond();
});

test('the Supabase auth adapter maps sessions, events, verification and sign-out', async () => {
  const calls: unknown[] = [];
  let emit: ((event: string, session: unknown) => void) | undefined;
  const session = { access_token: 'jwt', expires_at: 1_900_000_000, user: { id: 'ana' } };
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user: { id: 'ana' } }, error: null }),
      onAuthStateChange(listener: (event: string, next: unknown) => void) {
        emit = listener;
        return { data: { subscription: { unsubscribe: () => calls.push('unsubscribed') } } };
      },
      signOut: async (options: unknown) => {
        calls.push(options);
        return { error: (options as { scope: string }).scope === 'others' ? { message: 'offline' } : null };
      },
    },
  } as unknown as DataSupabaseClient;
  const { auth } = createSupabaseDataPort(supabase);

  assert.deepEqual(await auth.session(), { userId: 'ana', accessToken: 'jwt', expiresAt: 1_900_000_000 });
  assert.equal(await auth.verifiedUserId(), 'ana');

  const events: unknown[] = [];
  const stop = auth.onChange((event, next) => events.push([event, next]));
  emit?.('SIGNED_IN', session);
  emit?.('SIGNED_OUT', null);
  stop();
  assert.deepEqual(events, [
    ['SIGNED_IN', { userId: 'ana', accessToken: 'jwt', expiresAt: 1_900_000_000 }],
    ['SIGNED_OUT', null],
  ]);
  assert.deepEqual(calls, ['unsubscribed']);

  await auth.signOut();
  assert.deepEqual(calls.at(-1), { scope: 'local' });
  await assert.rejects(auth.signOut('others'), { message: 'offline' });
  assert.deepEqual(calls.at(-1), { scope: 'others' });
});

test('a DataClient with its own realtime port subscribes to threads without Supabase Realtime', () => {
  const { realtime, watched } = recordingRealtime();
  const supabase = {} as DataSupabaseClient;
  const port: DataPort = { auth: fixedAuth('ana'), realtime, database: supabase };
  const client = createDataClient({ supabase, port, clubId });
  const changes: unknown[] = [];

  const stop = client.subscribeThread('cycle', 'cycle-1', change => changes.push(change.table));

  assert.equal(client.port, port);
  assert.deepEqual(watched.map(entry => entry.bindings), [[
    { event: '*', table: 'club_comments', filter: 'cycle_id=eq.cycle-1' },
    { event: '*', table: 'comment_reactions', filter: 'cycle_id=eq.cycle-1' },
  ]]);
  watched[0].listener.onChange({ table: 'club_comments' } as TableChange);
  assert.deepEqual(changes, ['club_comments']);
  stop();
  assert.equal(watched[0].stopped, true);
});

test('a DataClient checks the session through its auth port before a write', async () => {
  const supabase = {
    from() {
      throw new Error('a write must not start for another account');
    },
  } as unknown as DataSupabaseClient;
  const port: DataPort = { auth: fixedAuth('bia'), realtime: recordingRealtime().realtime, database: supabase };
  const client = createDataClient({ supabase, port, clubId });

  await assert.rejects(
    client.setVote({ userId: 'ana', isDemo: false, month: '2026-12', gameId: 'game-1', choice: 'would_play' }),
    (error: unknown) => error instanceof DataError && error.message === 'Sua sessão não está autorizada para essa operação.',
  );
});

test('a DataClient given only Supabase derives the Supabase port, and none without a client', () => {
  const { supabase } = fakeRealtimeClient();
  assert.equal(createDataClient({ supabase }).port, createSupabaseDataPort(supabase));
  assert.equal(createDataClient().port, null);
  assert.deepEqual(createDataClient().subscribeThread('cycle', 'cycle-1', () => undefined)(), undefined);
});

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { ChangeBinding, TableChange } from '../realtime';
import { createCfRealtimePort, realtimeRoute, type CfRealtimeOptions, type RealtimeSocket } from './cf-realtime';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CLUB = '33333333-3333-4333-8333-333333333333';
const CLUB_B = '44444444-4444-4444-8444-444444444444';
const CYCLE = '55555555-5555-4555-8555-555555555555';

class FakeSocket implements RealtimeSocket {
  static all: FakeSocket[] = [];
  onopen: RealtimeSocket['onopen'] = null;
  onmessage: RealtimeSocket['onmessage'] = null;
  onclose: RealtimeSocket['onclose'] = null;
  onerror: RealtimeSocket['onerror'] = null;
  sent: string[] = [];
  closedWith: { code?: number; reason?: string } | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code?: number, reason?: string) {
    this.closedWith = { code, reason };
  }

  open() {
    this.onopen?.({});
  }

  receive(data: string) {
    this.onmessage?.({ data });
  }

  change(event: Record<string, unknown>, id?: string) {
    this.receive(JSON.stringify({ type: 'change', ...(id ? { id } : {}), event: { commit_timestamp: '2026-12-13T12:00:00Z', old: {}, new: {}, ...event } }));
  }

  drop(code = 1006, reason?: string) {
    this.onclose?.({ code, reason });
  }
}

type Ticket = { status: number; scope?: string; authExpiresAt?: () => string };

function setup(overrides: Partial<CfRealtimeOptions> = {}, tickets: Ticket[] = []) {
  FakeSocket.all = [];
  const requests: Array<{ url: string; body: Record<string, unknown>; authorization: string | null }> = [];
  const port = createCfRealtimePort({
    baseUrl: 'https://api.test/',
    getAccessToken: async () => 'access-token',
    userId: USER,
    clubId: CLUB,
    WebSocket: FakeSocket,
    fetch: async (input, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      requests.push({ url: String(input), body, authorization: new Headers(init?.headers).get('authorization') });
      const reply = tickets.shift() ?? { status: 200 };
      if (reply.status !== 200) return Response.json({ error: 'nope' }, { status: reply.status });
      const target = body.scope === 'club' ? body.clubId : body.scope === 'goty' ? body.editionYear : USER;
      return Response.json({
        ticket: `t${requests.length}`,
        url: `wss://api.test/v1/realtime/ws/${String(body.scope)}/${String(target)}?ticket=t${requests.length}`,
        ...(reply.authExpiresAt ? { authExpiresAt: reply.authExpiresAt() } : {}),
      });
    },
    ...overrides,
  });
  return { port, requests };
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve));
}

function recorder() {
  const changes: TableChange[] = [];
  const statuses: string[] = [];
  return { changes, statuses, listener: { onChange: (change: TableChange) => changes.push(change), onStatus: (status: string) => statuses.push(status) } };
}

const notifications: ChangeBinding[] = [{ event: '*', table: 'user_notifications', filter: `user_id=eq.${USER}` }];
const cycles: ChangeBinding[] = [{ event: '*', table: 'club_cycles', filter: `club_id=eq.${CLUB}` }];

describe('realtimeRoute', () => {
  it('routes bindings to the Durable Object that owns their table', () => {
    assert.deepEqual(realtimeRoute(notifications, { userId: USER }), { scope: 'user', target: USER, key: `user:${USER}` });
    assert.equal(realtimeRoute([{ event: 'INSERT', table: 'user_reward_grants' }], { userId: USER })?.key, `user:${USER}`);
    assert.equal(realtimeRoute(cycles, {})?.key, `club:${CLUB}`);
    assert.equal(
      realtimeRoute([{ event: '*', table: 'club_comments', filter: `cycle_id=eq.${CYCLE}` }, { event: '*', table: 'comment_reactions', filter: `cycle_id=eq.${CYCLE}` }], { clubId: CLUB })?.key,
      `club:${CLUB}`,
    );
    assert.equal(
      realtimeRoute([{ event: '*', table: 'club_messages', filter: `thread_id=eq.${CYCLE}` }, { event: '*', table: 'club_message_reactions', filter: `club_id=eq.${CLUB_B}` }], { clubId: CLUB })?.key,
      `club:${CLUB_B}`,
    );
    assert.equal(realtimeRoute([{ event: 'UPDATE', table: 'goty_events', filter: 'edition_year=eq.2026' }, { event: 'UPDATE', table: 'goty_categories', filter: 'edition_year=eq.2026' }], {})?.key, 'goty:2026');
  });

  it('refuses mixed scopes, conflicting targets, missing ids, unknown tables and other users', () => {
    for (const bindings of [
      [...notifications, ...cycles],
      [...cycles, { event: '*', table: 'club_settings', filter: `club_id=eq.${CLUB_B}` }],
      [{ event: '*', table: 'club_comments', filter: `cycle_id=eq.${CYCLE}` }],
      [{ event: '*', table: 'profiles' }],
      [{ event: '*', table: 'club_cycles', filter: 'club_id=in.(a,b)' }],
      [{ event: 'UPDATE', table: 'goty_events' }],
      [{ event: '*', table: 'user_notifications', filter: `user_id=eq.${OTHER}` }],
      [],
    ] as ChangeBinding[][]) {
      assert.equal(realtimeRoute(bindings, { userId: USER }), null, JSON.stringify(bindings));
    }
  });
});

describe('createCfRealtimePort', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }));
  afterEach(() => mock.timers.reset());

  it('mints a ticket and opens one socket per Durable Object scope, shared by its listeners', async () => {
    const { port, requests } = setup();
    const a = recorder();
    const b = recorder();
    const c = recorder();
    port.watch(cycles, a.listener);
    port.watch([{ event: '*', table: 'club_settings', filter: `club_id=eq.${CLUB}` }], b.listener);
    port.watch(notifications, c.listener);
    await flush();
    assert.equal(FakeSocket.all.length, 2);
    assert.deepEqual(requests.map(entry => entry.body), [{ scope: 'club', clubId: CLUB }, { scope: 'user' }]);
    assert.equal(requests[0].url, 'https://api.test/v1/realtime/ticket');
    assert.equal(requests[0].authorization, 'Bearer access-token');
    assert.equal(FakeSocket.all[0].url, `wss://api.test/v1/realtime/ws/club/${CLUB}?ticket=t1`);
    FakeSocket.all[0].open();
    assert.deepEqual(a.statuses, ['SUBSCRIBED']);
    assert.deepEqual(b.statuses, ['SUBSCRIBED']);
    assert.deepEqual(c.statuses, []);
    port.close();
  });

  it('tells a late listener the socket is already subscribed', async () => {
    const { port } = setup();
    port.watch(cycles, recorder().listener);
    await flush();
    FakeSocket.all[0].open();
    const late = recorder();
    port.watch([{ event: 'INSERT', table: 'club_meetings', filter: `club_id=eq.${CLUB}` }], late.listener);
    assert.deepEqual(late.statuses, ['SUBSCRIBED']);
    assert.equal(FakeSocket.all.length, 1);
    port.close();
  });

  it('delivers each change only to the listeners whose table, event and filter match', async () => {
    const { port } = setup();
    const all = recorder();
    const inserts = recorder();
    const thread = recorder();
    port.watch([{ event: '*', table: 'club_meetings', filter: `club_id=eq.${CLUB}` }], all.listener);
    port.watch([{ event: 'INSERT', table: 'club_meetings', filter: `club_id=eq.${CLUB}` }], inserts.listener);
    port.watch([{ event: '*', table: 'club_comments', filter: `cycle_id=eq.${CYCLE}` }], thread.listener);
    await flush();
    const socket = FakeSocket.all[0];
    socket.open();
    socket.change({ table: 'club_meetings', eventType: 'INSERT', new: { id: 'm1', club_id: CLUB } });
    socket.change({ table: 'club_meetings', eventType: 'UPDATE', new: { id: 'm1', club_id: CLUB }, old: {} });
    socket.change({ table: 'club_meetings', eventType: 'DELETE', old: { id: 'm1', club_id: CLUB } });
    socket.change({ table: 'club_meetings', eventType: 'DELETE', new: { id: 'm2', club_id: CLUB }, old: { id: 'm2' } });
    socket.change({ table: 'club_comments', eventType: 'UPDATE', new: { id: 'c1', cycle_id: 'other' }, old: { id: 'c1', cycle_id: CYCLE } });
    socket.change({ table: 'club_comments', eventType: 'INSERT', new: { id: 'c2', cycle_id: 'other' } });
    socket.change({ table: 'club_cycles', eventType: 'UPDATE', new: { club_id: CLUB } });
    socket.receive('not json');
    socket.receive(JSON.stringify({ type: 'change', event: { table: 'profiles', eventType: 'INSERT', new: {} } }));
    assert.deepEqual(all.changes.map(change => change.eventType), ['INSERT', 'UPDATE', 'DELETE']);
    assert.deepEqual(inserts.changes.map(change => (change.new as { id: string }).id), ['m1']);
    assert.deepEqual(thread.changes.map(change => (change.old as { id: string }).id), ['c1']);
    assert.equal(all.changes[0].table, 'club_meetings');
    assert.equal(all.changes[0].schema, 'public');
    port.close();
  });

  it('hands the message of a frame to who listens to its event, and nothing to the others', async () => {
    const { port } = setup();
    const seen: unknown[][] = [];
    const comments: ChangeBinding[] = [{ event: '*', table: 'club_comments', filter: `cycle_id=eq.${CYCLE}` }, ...cycles];
    port.watch(comments, { onChange: (change, message) => seen.push([change.table, message]) });
    await flush();
    const socket = FakeSocket.all.at(-1)!;
    const event = { table: 'club_comments', eventType: 'INSERT', new: { id: 'c1', cycle_id: CYCLE }, old: {} };
    socket.receive(JSON.stringify({ type: 'change', id: 'f1', event, message: { id: 'c1', body: 'oi' } }));
    socket.receive(JSON.stringify({ type: 'change', id: 'f1', event, message: { id: 'c1', body: 'oi' } }));
    socket.receive(JSON.stringify({ type: 'change', id: 'f2', event: { ...event, new: { id: 'c2', cycle_id: 'other' } }, message: { id: 'c2', body: 'de outra conversa' } }));
    socket.change({ table: 'club_cycles', eventType: 'UPDATE', new: { club_id: CLUB } });
    assert.deepEqual(seen, [['club_comments', { id: 'c1', body: 'oi' }], ['club_cycles', undefined]]);
    port.close();
  });

  it('keeps an idle socket for the release window and reuses it when a listener returns in time', async () => {
    const { port, requests } = setup();
    const stop = port.watch(cycles, recorder().listener);
    await flush();
    FakeSocket.all[0].open();
    stop();
    mock.timers.tick(999);
    assert.equal(FakeSocket.all[0].closedWith, null);
    const again = recorder();
    const stopAgain = port.watch(cycles, again.listener);
    assert.deepEqual(again.statuses, ['SUBSCRIBED']);
    mock.timers.tick(5_000);
    assert.equal(FakeSocket.all[0].closedWith, null);
    stopAgain();
    mock.timers.tick(1_000);
    assert.deepEqual(FakeSocket.all[0].closedWith, { code: 1000, reason: 'released' });
    assert.equal(requests.length, 1);
    port.close();
  });

  it('pings every interval, and reconnects with a fresh ticket when a pong does not come back', async () => {
    const { port, requests } = setup({ pingIntervalMs: 25_000, pongTimeoutMs: 10_000 });
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    assert.deepEqual(first.sent, ['ping']);
    first.receive('pong');
    mock.timers.tick(25_000);
    assert.deepEqual(first.sent, ['ping', 'ping']);
    first.receive('pong');
    mock.timers.tick(25_000);
    mock.timers.tick(10_000);
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'released' });
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'TIMED_OUT']);
    mock.timers.tick(999);
    await flush();
    assert.equal(FakeSocket.all.length, 1);
    mock.timers.tick(1);
    await flush();
    assert.equal(FakeSocket.all.length, 2);
    assert.equal(requests.length, 2);
    assert.notEqual(FakeSocket.all[1].url, first.url);
    FakeSocket.all[1].open();
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'TIMED_OUT', 'SUBSCRIBED']);
    port.close();
  });

  it('backs off 1 s, 5 s and 30 s between failed reconnects and resets after a successful one', async () => {
    const { port } = setup({}, [{ status: 200 }, { status: 503 }, { status: 503 }, { status: 503 }, { status: 503 }]);
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    FakeSocket.all[0].open();
    FakeSocket.all[0].onerror?.({});
    FakeSocket.all[0].drop();
    const delays: number[] = [];
    let waited = 0;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const before = watcher.statuses.length;
      while (watcher.statuses.length === before) {
        mock.timers.tick(1_000);
        waited += 1_000;
        await flush();
      }
      delays.push(waited);
      waited = 0;
    }
    assert.deepEqual(delays, [1_000, 5_000, 30_000, 30_000]);
    assert.equal(watcher.statuses[1], 'CHANNEL_ERROR');
    mock.timers.tick(30_000);
    await flush();
    FakeSocket.all[1].open();
    FakeSocket.all[1].drop(1001);
    assert.equal(watcher.statuses.at(-1), 'CLOSED');
    mock.timers.tick(1_000);
    await flush();
    assert.equal(FakeSocket.all.length, 3);
    port.close();
  });

  it('reconnects as soon as the network is back, without waiting for the next attempt', async () => {
    let online = () => {};
    let listening = false;
    const { port, requests } = setup({ onOnline: wake => { online = wake; listening = true; return () => { listening = false; }; } }, [{ status: 200 }, { status: 503 }, { status: 503 }]);
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    FakeSocket.all[0].open();
    FakeSocket.all[0].drop();
    for (const wait of [1_000, 5_000]) {
      mock.timers.tick(wait);
      await flush();
    }
    assert.equal(requests.length, 3);
    online();
    await flush();
    assert.equal(requests.length, 4);
    FakeSocket.all[1].open();
    assert.equal(watcher.statuses.at(-1), 'SUBSCRIBED');
    mock.timers.tick(24_000);
    await flush();
    assert.equal(requests.length, 4, 'the attempt that was waiting does not run too');
    port.close();
    assert.equal(listening, false);
  });

  it('checks an open socket when the network is back, and leaves a refused one closed', async () => {
    let online = () => {};
    const { port, requests } = setup({ onOnline: wake => { online = wake; return () => {}; } });
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    const [socket] = FakeSocket.all;
    socket.open();
    socket.receive('pong');
    online();
    assert.deepEqual(socket.sent, ['ping', 'ping']);
    mock.timers.tick(10_000);
    assert.equal(watcher.statuses.at(-1), 'TIMED_OUT');
    mock.timers.tick(1_000);
    await flush();
    FakeSocket.all[1].open();
    FakeSocket.all[1].drop(4003);
    online();
    await flush();
    assert.equal(requests.length, 2);
    port.close();
  });

  it('stops reconnecting when the server signs the member out or revokes the membership', async () => {
    for (const code of [4001, 4003]) {
      const { port, requests } = setup();
      const watcher = recorder();
      port.watch(cycles, watcher.listener);
      await flush();
      FakeSocket.all[0].open();
      FakeSocket.all[0].drop(code);
      mock.timers.tick(120_000);
      await flush();
      assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED'], String(code));
      assert.equal(requests.length, 1);
      assert.equal(FakeSocket.all.length, 1);
      port.close();
    }
  });

  it('stops when the ticket is refused or there is no session, and retries when a new listener arrives', async () => {
    const { port, requests } = setup({}, [{ status: 403 }]);
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    mock.timers.tick(60_000);
    await flush();
    assert.deepEqual(watcher.statuses, ['CLOSED']);
    assert.equal(FakeSocket.all.length, 0);
    port.watch(cycles, recorder().listener);
    await flush();
    assert.equal(requests.length, 2);
    assert.equal(FakeSocket.all.length, 1);
    port.close();

    const signedOut = setup({ getAccessToken: async () => null });
    const nobody = recorder();
    signedOut.port.watch(notifications, nobody.listener);
    await flush();
    assert.deepEqual(nobody.statuses, ['CLOSED']);
    assert.equal(signedOut.requests.length, 0);
    signedOut.port.close();
  });

  it('reports CHANNEL_ERROR for bindings it cannot route, without opening anything', async () => {
    const { port, requests } = setup();
    const watcher = recorder();
    const stop = port.watch([...notifications, ...cycles], watcher.listener);
    await flush();
    assert.deepEqual(watcher.statuses, ['CHANNEL_ERROR']);
    assert.equal(requests.length, 0);
    stop();
    port.close();
  });

  it('tears every socket and timer down on close and never reconnects afterwards', async () => {
    const { port, requests } = setup();
    port.watch(cycles, recorder().listener);
    port.watch(notifications, recorder().listener);
    port.watch([{ event: 'UPDATE', table: 'goty_events', filter: 'edition_year=eq.2026' }], recorder().listener);
    await flush();
    for (const socket of FakeSocket.all) socket.open();
    FakeSocket.all[2].drop();
    port.close();
    assert.ok(FakeSocket.all.every(socket => socket.closedWith?.code === 1000));
    mock.timers.tick(10 * 60_000);
    await flush();
    assert.equal(FakeSocket.all.length, 3);
    assert.equal(requests.length, 3);
    const after = recorder();
    port.watch(cycles, after.listener);
    assert.deepEqual(after.statuses, ['CHANNEL_ERROR']);
  });

  it('drops a ticket that resolves after the listener left', async () => {
    let release: (value: string) => void = () => undefined;
    const { port, requests } = setup({ getAccessToken: () => new Promise(resolve => { release = resolve; }) });
    const stop = port.watch(cycles, recorder().listener);
    stop();
    release('late-token');
    await flush();
    assert.equal(requests.length, 0);
    assert.equal(FakeSocket.all.length, 0);
    port.close();
  });

  it('forgets a socket that drops during the release window, so a returning listener dials a fresh one', async () => {
    const { port, requests } = setup();
    const stop = port.watch(cycles, recorder().listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    stop();
    mock.timers.tick(100);
    first.drop(1006);
    mock.timers.tick(100);
    const back = recorder();
    port.watch(cycles, back.listener);
    await flush();
    assert.equal(requests.length, 2);
    assert.equal(FakeSocket.all.length, 2);
    const second = FakeSocket.all[1];
    second.open();
    assert.deepEqual(back.statuses, ['SUBSCRIBED']);
    second.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'c1', club_id: CLUB } });
    assert.deepEqual(back.changes.map(change => (change.new as { id: string }).id), ['c1']);
    assert.equal(second.closedWith, null);
    port.close();
  });

  it('renews the ticket before the session expires and swaps sockets without a status change', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    const expiry = () => new Date(Date.now() + 15 * 60_000).toISOString();
    const { port, requests } = setup({ pongTimeoutMs: 60 * 60_000 }, [{ status: 200, authExpiresAt: expiry }, { status: 200, authExpiresAt: expiry }]);
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    mock.timers.tick(14 * 60_000 + 29_000);
    await flush();
    assert.equal(requests.length, 1);
    mock.timers.tick(1_000);
    await flush();
    assert.equal(requests.length, 2);
    const second = FakeSocket.all[1];
    first.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'before', club_id: CLUB } }, 'frame-1');
    second.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'ignored', club_id: CLUB } }, 'frame-pre');
    second.open();
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'renewed' });
    first.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'stale', club_id: CLUB } }, 'frame-stale');
    second.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'before', club_id: CLUB } }, 'frame-1');
    second.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'after', club_id: CLUB } }, 'frame-2');
    assert.deepEqual(watcher.changes.map(change => (change.new as { id: string }).id), ['before', 'after']);
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED']);
    assert.equal(second.sent[0], 'ping');
    port.close();
  });

  it('stops when the renewal ticket is refused after sign-out', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    const expiry = () => new Date(Date.now() + 60_000).toISOString();
    const { port, requests } = setup({ pongTimeoutMs: 60 * 60_000 }, [{ status: 200, authExpiresAt: expiry }, { status: 401 }]);
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    FakeSocket.all[0].open();
    mock.timers.tick(30_000);
    await flush();
    assert.equal(requests.length, 2);
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED']);
    assert.deepEqual(FakeSocket.all[0].closedWith, { code: 1000, reason: 'released' });
    mock.timers.tick(10 * 60_000);
    await flush();
    assert.equal(requests.length, 2);
    port.close();
  });

  it('reconnects after a session_expired close but stays down after logged_out', async () => {
    const expired = setup();
    const watcher = recorder();
    expired.port.watch(cycles, watcher.listener);
    await flush();
    FakeSocket.all[0].open();
    FakeSocket.all[0].drop(4001, 'session_expired');
    mock.timers.tick(1_000);
    await flush();
    assert.equal(expired.requests.length, 2);
    assert.equal(FakeSocket.all.length, 2);
    expired.port.close();

    const out = setup();
    const gone = recorder();
    out.port.watch(cycles, gone.listener);
    await flush();
    FakeSocket.all[0].open();
    FakeSocket.all[0].drop(4001, 'logged_out');
    mock.timers.tick(60_000);
    await flush();
    assert.deepEqual(gone.statuses, ['SUBSCRIBED', 'CLOSED']);
    assert.equal(out.requests.length, 1);
    out.port.close();
  });

  it('retries renewal when the replacement socket fails before opening, and swaps before expiry', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    const expiry = (ms: number) => () => new Date(Date.now() + ms).toISOString();
    const { port, requests } = setup(
      { pongTimeoutMs: 60 * 60_000, reopenMs: [1_000, 5_000] },
      [
        { status: 200, authExpiresAt: expiry(60_000) },
        { status: 200, authExpiresAt: expiry(15 * 60_000) },
        { status: 200, authExpiresAt: expiry(15 * 60_000) },
      ],
    );
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    mock.timers.tick(30_000);
    await flush();
    assert.equal(FakeSocket.all.length, 2);
    FakeSocket.all[1].onerror?.({});
    mock.timers.tick(999);
    await flush();
    assert.equal(FakeSocket.all.length, 2);
    mock.timers.tick(1);
    await flush();
    assert.equal(requests.length, 3);
    assert.equal(FakeSocket.all.length, 3);
    const third = FakeSocket.all[2];
    third.open();
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'renewed' });
    third.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'after-retry', club_id: CLUB } }, 'frame-retry');
    assert.deepEqual(watcher.changes.map(change => (change.new as { id: string }).id), ['after-retry']);
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED']);
    port.close();
  });

  it('closes and reconnects at previousExpiry when renewal never opens in time', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    const expiry = (ms: number) => () => new Date(Date.now() + ms).toISOString();
    const { port, requests } = setup(
      { pongTimeoutMs: 60 * 60_000, reopenMs: [1_000, 5_000] },
      [
        { status: 200, authExpiresAt: expiry(32_000) },
        { status: 200, authExpiresAt: expiry(15 * 60_000) },
        { status: 200, authExpiresAt: expiry(15 * 60_000) },
        { status: 200, authExpiresAt: expiry(15 * 60_000) },
      ],
    );
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    mock.timers.tick(2_000);
    await flush();
    assert.equal(FakeSocket.all.length, 2);
    FakeSocket.all[1].drop(1006);
    mock.timers.tick(1_000);
    await flush();
    assert.equal(FakeSocket.all.length, 3);
    mock.timers.tick(29_000);
    await flush();
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED']);
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'released' });
    mock.timers.tick(1_000);
    await flush();
    assert.equal(requests.length, 4);
    assert.equal(FakeSocket.all.length, 4);
    FakeSocket.all[3].open();
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED', 'SUBSCRIBED']);
    port.close();
  });

  it('halts immediately when a renewal socket closes with a sign-out code', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    const expiry = () => new Date(Date.now() + 60_000).toISOString();
    const { port, requests } = setup(
      { pongTimeoutMs: 60 * 60_000 },
      [
        { status: 200, authExpiresAt: expiry },
        { status: 200, authExpiresAt: expiry },
      ],
    );
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    FakeSocket.all[0].open();
    mock.timers.tick(30_000);
    await flush();
    assert.equal(FakeSocket.all.length, 2);
    FakeSocket.all[1].drop(4001, 'logged_out');
    mock.timers.tick(60_000);
    await flush();
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED']);
    assert.equal(requests.length, 2);
    port.close();
  });

  it('closes and reconnects at authExpiresAt even when a renewal ticket fetch hangs past expiry', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    let releaseStalled: () => void = () => undefined;
    let calls = 0;
    const { port } = setup({
      pongTimeoutMs: 60 * 60_000,
      reopenMs: [1_000],
      fetch: async () => {
        calls += 1;
        if (calls === 2) {
          await new Promise<void>(resolve => {
            releaseStalled = resolve;
          });
        }
        const expires = calls === 1 ? 32_000 : 15 * 60_000;
        return Response.json({
          ticket: `t${calls}`,
          url: `wss://api.test/v1/realtime/ws/club/${CLUB}?ticket=t${calls}`,
          authExpiresAt: new Date(Date.now() + expires).toISOString(),
        });
      },
    });
    const watcher = recorder();
    port.watch(cycles, watcher.listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    mock.timers.tick(2_000);
    await flush();
    assert.equal(calls, 2);
    mock.timers.tick(30_000);
    await flush();
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED']);
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'released' });
    releaseStalled();
    await flush();
    mock.timers.tick(1_000);
    await flush();
    assert.equal(calls, 3);
    assert.equal(FakeSocket.all.length, 2);
    FakeSocket.all[1].open();
    assert.deepEqual(watcher.statuses, ['SUBSCRIBED', 'CLOSED', 'SUBSCRIBED']);
    port.close();
  });

  it('resumes renewal when a listener leaves and returns during the release window across the renew moment', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-13T12:00:00Z') });
    const expiry = (ms: number) => () => new Date(Date.now() + ms).toISOString();
    const { port, requests } = setup(
      { pongTimeoutMs: 60 * 60_000, releaseMs: 1_000 },
      [
        { status: 200, authExpiresAt: expiry(5_000) },
        { status: 200, authExpiresAt: expiry(15 * 60_000) },
      ],
    );
    const stop = port.watch(cycles, recorder().listener);
    await flush();
    const first = FakeSocket.all[0];
    first.open();
    mock.timers.tick(600);
    stop();
    mock.timers.tick(800);
    await flush();
    assert.equal(requests.length, 1);
    const returning = recorder();
    port.watch(cycles, returning.listener);
    mock.timers.tick(1);
    await flush();
    assert.equal(requests.length, 2);
    assert.equal(FakeSocket.all.length, 2);
    const second = FakeSocket.all[1];
    second.open();
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'renewed' });
    mock.timers.tick(10_000);
    await flush();
    second.change({ table: 'club_cycles', eventType: 'UPDATE', new: { id: 'survived', club_id: CLUB } }, 'frame-survived');
    assert.deepEqual(returning.changes.map(change => (change.new as { id: string }).id), ['survived']);
    assert.deepEqual(returning.statuses, ['SUBSCRIBED']);
    port.close();
  });
});

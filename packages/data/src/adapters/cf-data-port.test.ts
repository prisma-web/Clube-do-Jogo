import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { DataSupabaseClient } from '../supabase';
import { createCfAuthPort, type RefreshTokenStore } from './cf-auth';
import { createCfDataPort, type CfDataPortOptions } from './cf-data-port';
import { createCfRealtimeHub, type RealtimeSocket } from './cf-realtime';

const API = 'https://api.test';
const POSTGREST = 'https://db.test/neondb/rest/v1';
const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';
const CLUB = '33333333-3333-4333-8333-333333333333';

class FakeSocket implements RealtimeSocket {
  static all: FakeSocket[] = [];
  onopen: RealtimeSocket['onopen'] = null;
  onmessage: RealtimeSocket['onmessage'] = null;
  onclose: RealtimeSocket['onclose'] = null;
  onerror: RealtimeSocket['onerror'] = null;
  closedWith: { code?: number; reason?: string } | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  send() {
    return undefined;
  }

  close(code?: number, reason?: string) {
    this.closedWith = { code, reason };
  }
}

class MemoryStore implements RefreshTokenStore {
  constructor(public token: string | null = null) {}
  async get() {
    return this.token;
  }
  async set(token: string) {
    this.token = token;
  }
  async clear() {
    this.token = null;
  }
}

const opened: Array<{ close(): void }> = [];

afterEach(() => {
  for (const port of opened.splice(0)) port.close();
});

function setup(overrides: Partial<CfDataPortOptions> = {}) {
  FakeSocket.all = [];
  const calls: Array<{ url: URL; authorization: string | null; body: Record<string, unknown> }> = [];
  let user = ANA;
  let issued = 0;
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof URL ? input.href : input));
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    calls.push({ url, authorization: new Headers(init?.headers).get('authorization'), body });
    if (url.pathname === '/v1/auth/refresh' || url.pathname === '/v1/auth/exchange') {
      issued += 1;
      return Response.json({ access_token: `access-${issued}`, expires_in: 900, user: { id: user }, refresh_token: `refresh-${issued}` });
    }
    if (url.pathname === '/v1/auth/logout') return new Response(null, { status: 204 });
    if (url.pathname === '/v1/realtime/ticket') {
      return Response.json({ url: `wss://api.test/v1/realtime/ws/${String(body.scope)}/${user}?ticket=t${calls.length}` });
    }
    return Response.json([]);
  };
  const port = createCfDataPort({
    apiBaseUrl: API,
    postgrestUrl: POSTGREST,
    platform: 'mobile',
    refreshTokenStore: new MemoryStore('stored'),
    clubId: CLUB,
    fetch,
    WebSocket: FakeSocket,
    ...overrides,
  });
  opened.push(port);
  return { port, calls, signInAs: (id: string) => (user = id), fetch };
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve));
}

const notifications = (userId: string) => [{ event: '*' as const, table: 'user_notifications', filter: `user_id=eq.${userId}` }];

describe('createCfDataPort', () => {
  it('wires the cf-auth access token into Neon reads and realtime tickets', async () => {
    const { port, calls } = setup();
    const statuses: string[] = [];
    port.realtime.watch(notifications(ANA), { onChange: () => undefined, onStatus: status => statuses.push(status) });
    await flush();
    FakeSocket.all[0].onopen?.({});
    await (port.database as DataSupabaseClient).from('games').select('id');
    const ticket = calls.find(call => call.url.pathname === '/v1/realtime/ticket');
    const read = calls.find(call => call.url.href.startsWith(POSTGREST));
    assert.equal(ticket?.authorization, 'Bearer access-1');
    assert.deepEqual(ticket?.body, { scope: 'user' });
    assert.equal(read?.authorization, 'Bearer access-1');
    assert.deepEqual(statuses, ['SUBSCRIBED']);
    assert.equal(calls.filter(call => call.url.pathname === '/v1/auth/refresh').length, 1);
  });

  it('closes realtime sockets on sign-out and opens no new ones', async () => {
    const { port, calls } = setup();
    const statuses: string[] = [];
    port.realtime.watch(notifications(ANA), { onChange: () => undefined, onStatus: status => statuses.push(status) });
    await flush();
    const socket = FakeSocket.all[0];
    socket.onopen?.({});
    await port.auth.signOut();
    await flush();
    assert.deepEqual(socket.closedWith, { code: 1000, reason: 'released' });
    assert.deepEqual(statuses, ['SUBSCRIBED', 'CLOSED']);
    const tickets = calls.filter(call => call.url.pathname === '/v1/realtime/ticket').length;
    port.realtime.watch(notifications(ANA), { onChange: () => undefined });
    await flush();
    assert.equal(calls.filter(call => call.url.pathname === '/v1/realtime/ticket').length, tickets);
    assert.equal(FakeSocket.all.length, 1);
  });

  it('re-scopes live watches to the next user that signs in', async () => {
    const { port, calls, signInAs } = setup();
    const statuses: string[] = [];
    port.realtime.watch([{ event: '*', table: 'club_comments', filter: `club_id=eq.${CLUB}` }], {
      onChange: () => undefined,
      onStatus: status => statuses.push(status),
    });
    await flush();
    const first = FakeSocket.all[0];
    first.onopen?.({});
    signInAs(BRUNO);
    await port.auth.exchangeCode('code', 'v'.repeat(43));
    await flush();
    assert.deepEqual(first.closedWith, { code: 1000, reason: 'released' });
    const tickets = calls.filter(call => call.url.pathname === '/v1/realtime/ticket');
    assert.equal(tickets.length, 2);
    assert.deepEqual(tickets[1].body, { scope: 'club', clubId: CLUB });
    assert.equal(tickets[1].authorization, 'Bearer access-2');
    assert.equal(FakeSocket.all.length, 2);
  });

  it('stops everything on close() and leaves a shared auth port open', async () => {
    const shared = setup();
    const auth = createCfAuthPort({ baseUrl: API, platform: 'mobile', refreshTokenStore: new MemoryStore('stored'), fetch: shared.fetch });
    opened.push(auth);
    const { port } = setup({ auth });
    const statuses: string[] = [];
    port.realtime.watch(notifications(ANA), { onChange: () => undefined });
    await flush();
    const socket = FakeSocket.all[0];
    socket.onopen?.({});
    port.close();
    assert.deepEqual(socket.closedWith, { code: 1000, reason: 'released' });
    port.realtime.watch(notifications(ANA), { onChange: () => undefined, onStatus: status => statuses.push(status) });
    assert.deepEqual(statuses, ['CHANNEL_ERROR']);
    assert.equal(await auth.getAccessToken({ forceRefresh: true }) !== null, true);
  });
});

class TopicSocket implements RealtimeSocket {
  static all: TopicSocket[] = [];
  onopen: RealtimeSocket['onopen'] = null;
  onmessage: RealtimeSocket['onmessage'] = null;
  onclose: RealtimeSocket['onclose'] = null;
  onerror: RealtimeSocket['onerror'] = null;
  closedWith: { code?: number; reason?: string } | null = null;

  constructor(readonly url: string) {
    TopicSocket.all.push(this);
  }

  get topic() {
    return new URL(this.url).pathname.replace('/v1/realtime/ws/', '');
  }

  send() {
    return undefined;
  }

  close(code?: number, reason?: string) {
    this.closedWith = { code, reason };
  }

  change(event: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify({ type: 'change', event: { commit_timestamp: '2026-12-13T12:00:00Z', old: {}, new: {}, ...event } }) });
  }
}

const GOTY_2026 = [{ event: '*' as const, table: 'goty_events', filter: 'edition_year=eq.2026' }];
const clubComments = (filter?: string) => [{ event: '*' as const, table: 'club_comments', ...(filter ? { filter } : {}) }];
const userNotifications = (filter?: string) => [{ event: '*' as const, table: 'user_notifications', ...(filter ? { filter } : {}) }];

function shared() {
  TopicSocket.all = [];
  const tickets: Array<{ topic: string; authorization: string | null }> = [];
  let user = ANA;
  let issued = 0;
  let held: PromiseWithResolvers<void> | null = null;
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof URL ? input.href : input));
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url.pathname === '/v1/auth/refresh' || url.pathname === '/v1/auth/exchange') {
      issued += 1;
      return Response.json({ access_token: `access-${issued}`, expires_in: 900, user: { id: user }, refresh_token: `refresh-${issued}` });
    }
    if (url.pathname === '/v1/auth/logout') return new Response(null, { status: 204 });
    if (url.pathname === '/v1/realtime/ticket') {
      const topic = `${String(body.scope)}/${String(body.clubId ?? body.editionYear ?? user)}`;
      tickets.push({ topic, authorization: new Headers(init?.headers).get('authorization') });
      if (held) await held.promise;
      return Response.json({ url: `wss://api.test/v1/realtime/ws/${topic}` });
    }
    return Response.json([]);
  };
  const auth = createCfAuthPort({ baseUrl: API, platform: 'mobile', refreshTokenStore: new MemoryStore('stored'), fetch });
  const hub = createCfRealtimeHub({ baseUrl: API, auth, fetch, WebSocket: TopicSocket });
  const scope = (clubId: string | null) => {
    const port = createCfDataPort({ apiBaseUrl: API, postgrestUrl: POSTGREST, platform: 'mobile', realtime: hub, clubId, fetch });
    opened.push(port);
    return port;
  };
  opened.push(auth, hub);
  return {
    auth,
    hub,
    account: scope(null),
    club: scope(CLUB),
    tickets,
    signInAs: (id: string) => (user = id),
    hold: () => (held = Promise.withResolvers<void>()),
    release: () => {
      held?.resolve();
      held = null;
    },
  };
}

function listen() {
  const statuses: string[] = [];
  const changes: string[] = [];
  return {
    statuses,
    changes,
    listener: { onChange: (change: { table: string }) => changes.push(change.table), onStatus: (status: string) => statuses.push(status) },
  };
}

const live = () => TopicSocket.all.filter(socket => !socket.closedWith);
const topics = (sockets: TopicSocket[]) => sockets.map(socket => socket.topic).sort();

describe('createCfDataPort over a shared realtime hub', () => {
  it('releases a scope closed by an immediate subscription status on an existing topic', async () => {
    const { account, club } = shared();
    const active = listen();
    const closing = listen();
    account.realtime.watch(GOTY_2026, active.listener);
    await flush();
    const [socket] = live();
    socket.onopen?.({});
    club.realtime.watch(GOTY_2026, {
      ...closing.listener,
      onStatus: status => {
        if (status === 'SUBSCRIBED') club.close();
      },
    });
    socket.change({ table: 'goty_events', eventType: 'INSERT', new: { edition_year: 2026 } });
    assert.deepEqual(active.changes, ['goty_events']);
    assert.deepEqual(closing.changes, []);
    account.close();
    assert.deepEqual(live(), []);
  });

  it('skips a scope closed by another listener during the same status update', async () => {
    const { account, club } = shared();
    const closing = listen();
    account.realtime.watch(GOTY_2026, { onChange() {}, onStatus: () => club.close() });
    club.realtime.watch(GOTY_2026, closing.listener);
    await flush();
    const [socket] = live();
    socket.onopen?.({});
    assert.deepEqual(closing.statuses, []);
  });

  it('skips a scope closed by another listener during the same event', async () => {
    const { account, club } = shared();
    const closing = listen();
    account.realtime.watch(GOTY_2026, { onChange: () => club.close() });
    club.realtime.watch(GOTY_2026, closing.listener);
    await flush();
    const [socket] = live();
    socket.onopen?.({});
    socket.change({ table: 'goty_events', eventType: 'INSERT', new: { edition_year: 2026 } });
    assert.deepEqual(closing.changes, []);
    account.close();
    assert.deepEqual(live(), []);
  });

  it('opens one ticket and one socket per topic for every scope of the active user', async () => {
    const { account, club, tickets } = shared();
    const watchers = [account, club].flatMap(port =>
      [userNotifications(`user_id=eq.${ANA}`), GOTY_2026, clubComments(`club_id=eq.${CLUB}`)].map(bindings => {
        const seen = listen();
        port.realtime.watch(bindings, seen.listener);
        return seen;
      }),
    );
    await flush();
    assert.deepEqual(tickets.map(ticket => ticket.topic).sort(), ['club/' + CLUB, 'goty/2026', 'user/' + ANA]);
    assert.deepEqual(topics(TopicSocket.all), ['club/' + CLUB, 'goty/2026', 'user/' + ANA]);
    for (const socket of TopicSocket.all) socket.onopen?.({});
    assert.deepEqual(
      watchers.map(watcher => watcher.statuses),
      watchers.map(() => ['SUBSCRIBED']),
    );
    for (const socket of TopicSocket.all) {
      const table = socket.topic.startsWith('user/') ? 'user_notifications' : socket.topic.startsWith('goty/') ? 'goty_events' : 'club_comments';
      socket.change({ table, eventType: 'INSERT', new: { user_id: ANA, edition_year: 2026, club_id: CLUB } });
    }
    assert.deepEqual(
      watchers.map(watcher => watcher.changes),
      [['user_notifications'], ['goty_events'], ['club_comments'], ['user_notifications'], ['goty_events'], ['club_comments']],
    );
  });

  it('resolves the club and user fallbacks per scope onto the same connections', async () => {
    const { account, club, tickets } = shared();
    const accountClub = listen();
    const accountUser = listen();
    const clubFallback = listen();
    const userFallback = listen();
    const unscoped = listen();
    account.realtime.watch(clubComments(`club_id=eq.${CLUB}`), accountClub.listener);
    account.realtime.watch(userNotifications(`user_id=eq.${ANA}`), accountUser.listener);
    club.realtime.watch(clubComments(), clubFallback.listener);
    club.realtime.watch(userNotifications(), userFallback.listener);
    account.realtime.watch(clubComments(), unscoped.listener);
    await flush();
    assert.deepEqual(tickets.map(ticket => ticket.topic).sort(), ['club/' + CLUB, 'user/' + ANA]);
    assert.equal(TopicSocket.all.length, 2);
    assert.deepEqual(unscoped.statuses, ['CHANNEL_ERROR']);
    for (const socket of TopicSocket.all) socket.onopen?.({});
    assert.deepEqual([accountClub, accountUser, clubFallback, userFallback].map(watcher => watcher.statuses), [['SUBSCRIBED'], ['SUBSCRIBED'], ['SUBSCRIBED'], ['SUBSCRIBED']]);
  });

  it('closing one scope keeps the topics other scopes still watch', async () => {
    const { account, club, tickets } = shared();
    const accountUser = listen();
    const clubOnly = listen();
    const clubUser = listen();
    account.realtime.watch(userNotifications(`user_id=eq.${ANA}`), accountUser.listener);
    club.realtime.watch(clubComments(), clubOnly.listener);
    club.realtime.watch(userNotifications(), clubUser.listener);
    await flush();
    for (const socket of TopicSocket.all) socket.onopen?.({});
    club.close();
    assert.deepEqual(topics(live()), ['user/' + ANA]);
    assert.deepEqual(TopicSocket.all.find(socket => socket.topic.startsWith('club/'))?.closedWith, { code: 1000, reason: 'released' });
    live()[0].change({ table: 'user_notifications', eventType: 'INSERT', new: { user_id: ANA } });
    assert.deepEqual(accountUser.changes, ['user_notifications']);
    assert.deepEqual(clubUser.changes, []);
    const late = listen();
    club.realtime.watch(clubComments(), late.listener);
    assert.deepEqual(late.statuses, ['CHANNEL_ERROR']);
    account.close();
    assert.deepEqual(live(), []);
    assert.equal(tickets.length, 2);
  });

  it('re-scopes every scope to the next user with one ticket per topic', async () => {
    const { auth, account, club, tickets, signInAs } = shared();
    account.realtime.watch(userNotifications(), listen().listener);
    club.realtime.watch(userNotifications(), listen().listener);
    club.realtime.watch(GOTY_2026, listen().listener);
    account.realtime.watch(GOTY_2026, listen().listener);
    await flush();
    const first = [...TopicSocket.all];
    assert.equal(first.length, 2);
    for (const socket of first) socket.onopen?.({});
    signInAs(BRUNO);
    await auth.exchangeCode('code', 'v'.repeat(43));
    await flush();
    assert.deepEqual(
      first.map(socket => socket.closedWith),
      [{ code: 1000, reason: 'released' }, { code: 1000, reason: 'released' }],
    );
    assert.deepEqual(topics(live()), ['goty/2026', 'user/' + BRUNO]);
    assert.deepEqual(
      tickets.slice(2).map(ticket => ticket.authorization),
      ['Bearer access-2', 'Bearer access-2'],
    );
  });

  it('drops a ticket still in flight when the member signs out', async () => {
    const { auth, account, club, tickets, hold, release } = shared();
    await auth.session();
    hold();
    const accountGoty = listen();
    const clubGoty = listen();
    account.realtime.watch(GOTY_2026, accountGoty.listener);
    club.realtime.watch(GOTY_2026, clubGoty.listener);
    await flush();
    assert.equal(tickets.length, 1);
    await auth.signOut();
    release();
    await flush();
    assert.equal(TopicSocket.all.length, 0);
    assert.deepEqual([accountGoty.statuses, clubGoty.statuses], [['CLOSED'], ['CLOSED']]);
  });

  it('drops a ticket still in flight when another member signs in', async () => {
    const { auth, account, club, tickets, hold, release, signInAs } = shared();
    await auth.session();
    hold();
    account.realtime.watch(userNotifications(), listen().listener);
    club.realtime.watch(userNotifications(), listen().listener);
    await flush();
    assert.deepEqual(tickets.map(ticket => ticket.topic), ['user/' + ANA]);
    signInAs(BRUNO);
    await auth.exchangeCode('code', 'v'.repeat(43));
    release();
    await flush();
    assert.deepEqual(topics(TopicSocket.all), ['user/' + BRUNO]);
  });

  it('releases every connection when the hub closes and refuses later watches', async () => {
    const { hub, account, club } = shared();
    account.realtime.watch(GOTY_2026, listen().listener);
    club.realtime.watch(clubComments(), listen().listener);
    await flush();
    for (const socket of TopicSocket.all) socket.onopen?.({});
    hub.close();
    assert.deepEqual(live(), []);
    const late = listen();
    account.realtime.watch(GOTY_2026, late.listener);
    assert.deepEqual(late.statuses, ['CHANNEL_ERROR']);
  });
});

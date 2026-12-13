import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { DataSupabaseClient } from '../supabase';
import { createCfAuthPort, type RefreshTokenStore } from './cf-auth';
import { createCfDataPort, type CfDataPortOptions } from './cf-data-port';
import type { RealtimeSocket } from './cf-realtime';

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

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientProvider, useAddToVoteActions, useClubGameAdmin, type AddToVoteDeps, type ClientSession, type ClubGameDeps, type ClubGamePush } from '@clube-do-jogo/client';
import { clearPendingVoteEffects, createDataClient, VOTE_EFFECT_SETTLE_MS, type CfAuthPort, type CfDataPort } from '@clube-do-jogo/data';
import { createVoteLedgerStore } from '@clube-do-jogo/domain';
import { createMobileCfBackend } from '../../apps/mobile/src/platform/cf-backend';
import { createWebCfPorts } from '../../apps/web/src/lib/cf-ports';

const API = 'https://api.test';
const REST = 'https://db.test/neondb/rest/v1';
const BACKEND = { apiUrl: API, dataApiUrl: REST };
type Platform = 'mobile' | 'web';
const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';
const CLUB_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLUB_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const GAME = '33333333-3333-4333-8333-333333333333';

type Call = { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null; caller: string | null };

const ROLES: Record<string, Record<string, string>> = {
  [CLUB_A]: { [ANA]: 'admin', [BRUNO]: 'member' },
  [CLUB_B]: { [ANA]: 'member', [BRUNO]: 'owner' },
};

function cloud(platform: Platform) {
  let signedIn = ANA;
  const calls: Call[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.pathname === '/v1/auth/refresh') {
      return Response.json({ access_token: `access-${signedIn}`, expires_in: 900, user: { id: signedIn }, refresh_token: `refresh-${signedIn}` });
    }
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const caller = new Headers(init?.headers).get('authorization')?.replace('Bearer access-', '') ?? null;
    const path = url.origin === API ? url.pathname : url.pathname.replace('/neondb/rest/v1/', '');
    calls.push({ method, path, query: Object.fromEntries(url.searchParams), body, caller });
    const club = url.searchParams.get('club_id')?.replace('eq.', '') ?? '';
    if (path === '/v1/auth/me') return Response.json({ user_id: caller });
    if (path === 'club_cycles') return Response.json([{ id: `cycle-${club}`, month: '2026-11', game_id: 'game-old', started_at: '2026-11-01T00:00:00.000Z' }]);
    if (path === 'rpc/club_vote_privacy') return Response.json(null);
    if (path === 'rpc/club_capabilities') return Response.json({ max_votes_per_member: 5 });
    if (path === 'votes' && method === 'GET') return Response.json([]);
    if (path === 'votes' && method === 'POST') return new Response(null, { status: 201 });
    if (path === 'votes' && method === 'DELETE') return new Response(null, { status: 204 });
    if (path === 'club_memberships') {
      const role = ROLES[club]?.[url.searchParams.get('user_id')?.replace('eq.', '') ?? ''];
      return Response.json(role ? [{ role }] : []);
    }
    if (path === '/v1/realtime/writes/club-cycles') return Response.json({ month: '2026-12', undo_event_id: 'event-1' });
    throw new Error(`unexpected ${method} ${url.href}`);
  };
  let token: string | null = 'refresh-stored';
  const storage = { getItem: async () => token, setItem: async (_key: string, next: string) => void (token = next), removeItem: async () => void (token = null) };
  const backend: { auth: CfAuthPort; port(clubId: string | null): CfDataPort } =
    platform === 'mobile' ? createMobileCfBackend(BACKEND, { storage, fetch }) : createWebCfPorts(BACKEND, { fetch });
  const opened = new Set<CfDataPort>();
  const port = (clubId: string | null) => {
    const known = backend.port(clubId);
    opened.add(known);
    return known;
  };
  const auth = backend.auth;
  return {
    calls,
    port,
    async signIn(userId: string) {
      signedIn = userId;
      await auth.getAccessToken({ forceRefresh: true });
    },
    close() {
      for (const known of opened) known.close();
      auth.close();
    },
  };
}

const legacy = (): never => {
  throw new Error('the legacy Supabase client was used');
};

function session(userId: string, sessionEpoch: number, port: (clubId: string | null) => CfDataPort): ClientSession {
  return {
    ready: true,
    userId,
    isDemo: false,
    sessionEpoch,
    dataClient: createDataClient(),
    supabase: legacy,
    clubSupabase: legacy,
    dataPort: port,
    newId: () => 'id',
    notify: { show: () => undefined, dismiss: () => undefined },
  };
}

function mount(value: ClientSession, voteDeps: AddToVoteDeps, gameDeps: ClubGameDeps) {
  let hooks!: { voting: ReturnType<typeof useAddToVoteActions>; adminA: ReturnType<typeof useClubGameAdmin>; adminB: ReturnType<typeof useClubGameAdmin> };
  function Probe() {
    hooks = { voting: useAddToVoteActions(voteDeps), adminA: useClubGameAdmin(CLUB_A, gameDeps), adminB: useClubGameAdmin(CLUB_B, gameDeps) };
    return null;
  }
  renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(ClientProvider, { value } as Parameters<typeof ClientProvider>[0], createElement(Probe))));
  return hooks;
}

function deps() {
  const requests: Array<{ path: string; body: unknown }> = [];
  const pushes: ClubGamePush[] = [];
  const voteDeps: AddToVoteDeps = {
    ledger: createVoteLedgerStore(),
    request: async (path, init) => {
      requests.push({ path, body: JSON.parse(String(init?.body)) });
      return new Response('{}');
    },
  };
  const gameDeps: ClubGameDeps = { push: (input) => void pushes.push(input) };
  return { requests, pushes, voteDeps, gameDeps };
}

for (const platform of ['mobile', 'web'] as const) {
  test(`${platform}: add to vote reads, adds and removes each club through that club’s own data port`, { timeout: 10_000 }, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    clearPendingVoteEffects();
    const net = cloud(platform);
    t.after(() => net.close());
    const { requests, voteDeps, gameDeps } = deps();
    const { voting } = mount(session(ANA, 1, net.port), voteDeps, gameDeps);
    assert.ok(voting);

    const [a, b] = await Promise.all([voting.readTarget(CLUB_A, GAME), voting.readTarget(CLUB_B, GAME)]);
    assert.deepEqual([a.clubId, a.voteMonth, b.clubId, b.voteMonth, b.voteLimit], [CLUB_A, '2026-12', CLUB_B, '2026-12', 5]);
    const reads = net.calls.filter((call) => call.path === 'votes');
    assert.deepEqual(
      reads.map((call) => [call.query.club_id, call.query.user_id, call.caller]).sort(),
      [[`eq.${CLUB_A}`, `eq.${ANA}`, ANA], [`eq.${CLUB_B}`, `eq.${ANA}`, ANA]],
    );
    assert.ok(net.calls.every((call) => call.caller === ANA));

    assert.equal(await voting.add(CLUB_B, GAME, '2026-12'), 'added');
    const insert = net.calls.find((call) => call.path === 'votes' && call.method === 'POST');
    assert.deepEqual(insert?.body, { club_id: CLUB_B, user_id: ANA, game_id: GAME, vote_month: '2026-12', choice: 'would_play', reason: null, reason_text: null });
    t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
    assert.deepEqual(requests, [{ path: '/api/push/voting-threshold', body: { clubId: CLUB_B, action: 'vote-saved', voteMonth: '2026-12', gameId: GAME, gameIds: [GAME] } }]);

    assert.deepEqual(await voting.remove(CLUB_A, GAME, '2026-12'), { error: null });
    const removal = net.calls.find((call) => call.path === 'votes' && call.method === 'DELETE');
    assert.deepEqual(removal?.query, { club_id: `eq.${CLUB_A}`, user_id: `eq.${ANA}`, game_id: `eq.${GAME}`, vote_month: 'eq.2026-12', choice: 'eq.would_play' });
  });

  test(`${platform}: club game admin confirms the member and their role in that club through its port before writing, then notifies once`, { timeout: 10_000 }, async (t) => {
    const net = cloud(platform);
    t.after(() => net.close());
    const { pushes, voteDeps, gameDeps } = deps();
    const { adminA, adminB } = mount(session(ANA, 1, net.port), voteDeps, gameDeps);

    const preview = await adminA.preview(GAME, 'next');
    assert.deepEqual(preview, { gameId: GAME, mode: 'next', activeCycle: { month: '2026-11', gameId: 'game-old', updatedAt: '2026-11-01T00:00:00.000Z' }, targetMonth: '2026-12' });
    assert.deepEqual(net.calls.slice(0, 2).map((call) => [call.path, call.query.club_id, call.query.user_id, call.caller]), [
      ['/v1/auth/me', undefined, undefined, ANA],
      ['club_memberships', `eq.${CLUB_A}`, `eq.${ANA}`, ANA],
    ]);

    const result = await adminA.set(preview);
    assert.deepEqual(result, { month: '2026-12', gameId: GAME, status: 'active', undoEventId: 'event-1', outcome: 'applied' });
    const writes = net.calls.filter((call) => call.path === '/v1/realtime/writes/club-cycles');
    assert.deepEqual(writes.map((call) => call.body), [{ action: 'set-game', args: { target_club: CLUB_A, selected_game_id: GAME, mode: 'next' } }]);
    assert.deepEqual(pushes, [{ clubId: CLUB_A, gameId: GAME, month: '2026-12', mode: 'next', closedMonth: '2026-11' }]);

    await assert.rejects(adminB.preview(GAME, 'current'), /Somente administradores/);
    assert.equal(net.calls.filter((call) => call.path === '/v1/realtime/writes/club-cycles').length, 1);
  });

  test(`${platform}: after the account changes, hooks of the previous member refuse to act and the new member reads as themselves`, { timeout: 10_000 }, async (t) => {
    const net = cloud(platform);
    t.after(() => net.close());
    const { voteDeps, gameDeps } = deps();
    const before = mount(session(ANA, 1, net.port), voteDeps, gameDeps);
    await before.adminA.preview(GAME, 'current');

    await net.signIn(BRUNO);
    const seen = net.calls.length;
    await assert.rejects(before.adminB.preview(GAME, 'current'), /Sua sessão mudou/);
    assert.deepEqual(net.calls.slice(seen).map((call) => call.path), ['/v1/auth/me']);

    const after = mount(session(BRUNO, 2, net.port), voteDeps, gameDeps);
    assert.ok(after.voting);
    await after.voting.readTarget(CLUB_A, GAME);
    const read = net.calls.findLast((call) => call.path === 'votes');
    assert.deepEqual([read?.query.club_id, read?.query.user_id, read?.caller], [`eq.${CLUB_A}`, `eq.${BRUNO}`, BRUNO]);
    assert.equal((await after.adminB.preview(GAME, 'next')).targetMonth, '2026-12');
    await assert.rejects(after.adminA.preview(GAME, 'next'), /Somente administradores/);
  });
}

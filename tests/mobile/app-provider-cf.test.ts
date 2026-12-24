import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock, test, type TestContext } from 'node:test';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ClientSession } from '@clube-do-jogo/client';
import { CF_AUTH_SAME_WAKE_MS, CF_AUTH_SIGN_OUT_MS, CF_AUTH_TIMEOUT_MS, REST_TIMEOUT_MS } from '@clube-do-jogo/data';
import { AUTH_MESSAGES } from '@clube-do-jogo/domain';
import type { MobileCfBackend } from '../../apps/mobile/src/platform/cf-backend';

const USER = '22222222-2222-4222-8222-222222222222';
const QUERIES_KEY = `clube-do-jogo:queries:${USER}`;
const SNAPSHOT_KEY = `clube-do-jogo:session:${USER}`;

type Reply = () => Promise<Response>;

const foreground = new Set<(state: string) => void>();
const network = new Set<(status: { isConnected: boolean }) => void>();
const cache = new Map<string, string>();
const saved = new Map<string, string>();
const storage = {
  getItem: async (key: string) => saved.get(key) ?? null,
  setItem: async (key: string, value: string) => void saved.set(key, value),
  removeItem: async (key: string) => void saved.delete(key),
};
const confirmed: Reply = async () => new Response(null, { status: 204 });
const harness: { backend: MobileCfBackend | null; logout: Reply } = { backend: null, logout: confirmed };
const currentAuth = new Proxy({}, {
  get: (_target, key) => {
    const value = Reflect.get(harness.backend?.auth ?? {}, key);
    return typeof value === 'function' ? value.bind(harness.backend?.auth) : value;
  },
});

mock.module('react-native', {
  namedExports: {
    AppState: {
      currentState: 'active',
      addEventListener: (_type: string, listener: (state: string) => void) => {
        foreground.add(listener);
        return { remove: () => void foreground.delete(listener) };
      },
    },
  },
});
mock.module('expo-network', {
  namedExports: {
    getNetworkStateAsync: async () => ({ isConnected: true }),
    addNetworkStateListener: (listener: (status: { isConnected: boolean }) => void) => {
      network.add(listener);
      return { remove: () => void network.delete(listener) };
    },
  },
});
mock.module('../../apps/mobile/src/boot/query-storage.ts', {
  namedExports: {
    queryCacheStorage: {
      keys: () => [...cache.keys()],
      getItem: (key: string) => cache.get(key) ?? null,
      setItem: (key: string, value: string) => void cache.set(key, value),
      removeItem: (key: string) => void cache.delete(key),
    },
    queryCacheBuster: 'test',
    queryCacheIdle: () => () => undefined,
  },
});
mock.module('../../apps/mobile/src/platform/index.ts', {
  namedExports: {
    getMobileCf: () => (harness.backend ? { auth: currentAuth } : null),
    getMobileApiTransport: () => null,
    getMobileDataPort: (clubId: string | null) => harness.backend?.port(clubId) ?? null,
    getRankingFormula: () => 'default',
    nativeStorage: storage,
    nativeStorageKeys: async () => [...saved.keys()],
    getMobileSupabaseClient: () => null,
    getSupabaseConfig: () => null,
    signOutCurrentDevice: async () => undefined,
    bindSupabaseAppState: () => () => undefined,
  },
});
const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

const { useQuery } = createRequire(createRequire(import.meta.url).resolve('@clube-do-jogo/client'))('@tanstack/react-query') as typeof import('@tanstack/react-query');
const { ClientProvider, useCycles } = createRequire(import.meta.url)('@clube-do-jogo/client') as typeof import('@clube-do-jogo/client');
const cfBackend = import('../../apps/mobile/src/platform/cf-backend');
const appProvider = import('../../apps/mobile/src/boot/app-provider');

function tokens(accessToken: string, refreshToken: string) {
  return Response.json({ access_token: accessToken, token_type: 'bearer', expires_in: 900, user: { id: USER, email: 'bia@example.com' }, refresh_token: refreshToken });
}

const offline: Reply = () => Promise.reject(new TypeError('Network request failed'));
const unavailable: Reply = async () => Response.json({ error: 'unavailable' }, { status: 503 });
const revoked: Reply = async () => Response.json({ error: 'invalid_refresh_token' }, { status: 401 });
const online: Reply = async () => tokens('access-online', 'rotated-refresh');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

async function openApp(boot: Reply, stored = true, { rest, Child, keep, waits = true }: { rest?: (url: URL, init?: RequestInit) => unknown[] | Promise<Response>; Child?: React.ComponentType; keep?: Record<string, string>; waits?: boolean } = {}) {
  const [{ CF_REFRESH_TOKEN_KEY, createMobileCfBackend }, { AppProvider, useAppInternal }] = await Promise.all([cfBackend, appProvider]);
  cache.clear();
  saved.clear();
  foreground.clear();
  cache.set(QUERIES_KEY, JSON.stringify({ timestamp: Date.now(), buster: 'test', clientState: { queries: [], mutations: [] } }));
  cache.set(SNAPSHOT_KEY, JSON.stringify({ version: 1, userId: USER, savedAt: Date.now(), session: {} }));
  if (stored) saved.set(CF_REFRESH_TOKEN_KEY, 'stored-refresh');
  for (const [key, value] of Object.entries(keep ?? {})) saved.set(key, value);
  let refresh = boot;
  const backend = createMobileCfBackend(
    { apiUrl: 'https://api.example.com', dataApiUrl: 'https://data.example.com/rest/v1' },
    {
      storage,
      createCode: () => 'renewal-code-for-tests',
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const path = url.pathname;
        if (path === '/v1/auth/refresh') return refresh();
        if (path === '/v1/auth/exchange') return tokens('access-signed-in', 'signed-in-refresh');
        if (path === '/v1/auth/logout') return harness.logout();
        const rows = rest?.(url, init) ?? [];
        return rows instanceof Promise ? rows : Response.json(rows);
      },
    },
  );
  harness.backend = backend;
  let context: ReturnType<typeof useAppInternal> | null = null;
  const Probe = () => {
    context = useAppInternal();
    return Child ? React.createElement(Child) : null;
  };
  const root = createRoot({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} } as unknown as Element);
  await act(async () => root.render(React.createElement(AppProvider, null, React.createElement(Probe))));
  const current = () => {
    assert.ok(context);
    return context;
  };
  const until = async (label: string, done: () => boolean) => {
    for (let attempt = 0; attempt < 100 && !done(); attempt += 1) await act(tick);
    assert.ok(done(), `timed out waiting for ${label}`);
  };
  if (waits) await until('startup', () => current().ready);
  return {
    current,
    until,
    auth: backend.auth,
    view: () => ({ userId: current().userId, isDemo: current().isDemo, unavailable: current().sessionUnavailable, error: current().error, cached: [...cache.keys()].sort(), token: saved.get(CF_REFRESH_TOKEN_KEY) ?? null }),
    answer(next: Reply) {
      refresh = next;
    },
    reconnect(next: Reply = refresh) {
      refresh = next;
      for (const listener of network) listener({ isConnected: false });
      for (const listener of network) listener({ isConnected: true });
    },
    returnToForeground(next: Reply = refresh) {
      refresh = next;
      for (const listener of [...foreground]) listener('active');
    },
    leave() {
      for (const listener of [...foreground]) listener('background');
    },
    async resume(next: Reply) {
      await act(async () => {
        this.returnToForeground(next);
        await backend.auth.getAccessToken().catch(() => null);
        await tick();
      });
    },
    async close() {
      const queries = context?.queryClient;
      await act(async () => root.unmount());
      queries?.clear();
      backend.auth.close();
    },
  };
}

type OpenApp = Awaited<ReturnType<typeof openApp>>;

function shortenLimit(t: TestContext) {
  const real = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', ((run: () => void, ms?: number, ...rest: []) => real(run, ms === CF_AUTH_TIMEOUT_MS || ms === CF_AUTH_SIGN_OUT_MS ? 20 : ms, ...rest)) as typeof setTimeout);
}

const aMomentLater = () => new Promise(resolve => setTimeout(resolve, CF_AUTH_SAME_WAKE_MS + 10));

const kept = (error: string | null) => ({ userId: null, isDemo: false, unavailable: true, error, cached: [QUERIES_KEY, SNAPSHOT_KEY].sort(), token: 'stored-refresh' });
const signedOut = { userId: null, isDemo: false, unavailable: false, error: null, cached: [], token: null };

for (const [label, failure] of [
  ['offline', offline],
  ['on a 503 reply', unavailable],
] as const) {
  test(`the Cloudflare app opened ${label} keeps the cached session through repeated failures and signs out once the API rejects it`, async () => {
    const app = await openApp(failure);
    const restoreError = failure === offline ? 'Não foi possível conectar. Tente novamente.' : 'Não foi possível restaurar sua sessão.';
    assert.deepEqual(app.view(), kept(restoreError));
    await app.resume(failure);
    assert.deepEqual(app.view(), kept(restoreError));
    await app.resume(revoked);
    await app.until('the sign-out', () => app.current().error === null);
    assert.deepEqual(app.view(), signedOut);
    assert.equal(app.current().ready, true);
    await app.close();
  });
}

test('a member opening the app without a connection gets the retry screen, never the login, and enters once it returns', async () => {
  const { sessionGate } = await import('../../apps/mobile/src/boot/session-gate');
  const app = await openApp(offline);
  const gate = (path: string) => {
    const { ready, userId, mfaChallenge, sessionUnavailable } = app.current();
    return sessionGate({ path, ready, signedIn: !!userId, mfaPending: !!mfaChallenge, sessionUnavailable, dev: false });
  };
  assert.deepEqual(['/inicio', '/jogos', '/c/clube-teste/conversa'].map(gate), ['retry', 'retry', 'retry']);
  await act(async () => app.reconnect(online));
  await app.until('the sign-in', () => app.current().userId === USER);
  assert.equal(gate('/inicio'), 'open');
  await app.close();
});

test('opening the app reads the club cycles once and the club screen reuses them', async (t) => {
  const { useAppInternal } = await appProvider;
  const clubId = '33333333-3333-4333-8333-333333333333';
  const lists: string[] = [];
  const shown: (string | undefined)[] = [];
  let reply: (() => Promise<Response>) | null = null;
  const Months = () => {
    shown.push(useCycles().data?.activeMonth);
    return null;
  };
  const ClubScreen = () => {
    const { ready, userId, isDemo, sessionEpoch, dataClient } = useAppInternal();
    const session: ClientSession = { ready, userId, isDemo, sessionEpoch, dataClient, dataPort: () => null, newId: () => 'id', notify: { show() {}, dismiss() {} } };
    return React.createElement(ClientProvider, { value: session }, React.createElement(Months));
  };
  const app = await openApp(online, true, {
    Child: ClubScreen,
    rest(url) {
      if (url.pathname.endsWith('/club_memberships')) return [{ role: 'member', joined_at: '2026-01-01', clubs: { id: clubId, name: 'Clube', slug: 'clube', archived_at: null, club_settings: null } }];
      if (!url.pathname.endsWith('/club_cycles') || url.searchParams.get('select')?.includes('description')) return [];
      lists.push(url.searchParams.get('club_id') ?? '');
      return reply?.() ?? [{ id: 'c1', month: '2026-12', status: 'active', game_id: 'g1', game: { id: 'g1', title: 'Hades' } }];
    },
  });
  t.after(app.close);
  await app.until('the cycles', () => shown.at(-1) === '2026-12');
  assert.equal(app.current().activeMonth, '2026-12');
  for (let attempt = 0; attempt < 10; attempt += 1) await act(tick);
  assert.deepEqual(lists, [`eq.${clubId}`]);

  reply = async () => Response.json({ message: 'boom' }, { status: 500 });
  lists.length = 0;
  await act(async () => {
    await assert.rejects(app.current().refresh());
  });
  assert.equal(lists.length, 1);
  assert.equal(shown.at(-1), '2026-12');
});

test('a failed cycles read is an error in the app, unless a copy with games is saved', async (t) => {
  const [{ useAppInternal }, { useClubCycle }] = await Promise.all([appProvider, import('../../apps/mobile/src/areas/club/use-club-cycle')]);
  const clubId = '33333333-3333-4333-8333-333333333333';
  const active = { id: 'c1', month: '2026-12', status: 'active', game_id: 'g1', game: { id: 'g1', title: 'Hades' } };
  let answer: () => Promise<Response> = async () => Response.json([]);
  let view: ReturnType<typeof useClubCycle> | null = null;
  const Cycle = () => {
    view = useClubCycle();
    return null;
  };
  const ClubScreen = () => {
    const { ready, userId, isDemo, sessionEpoch, dataClient, queryClient } = useAppInternal();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    const session: ClientSession = { ready, userId, isDemo, sessionEpoch, dataClient, dataPort: () => null, newId: () => 'id', notify: { show() {}, dismiss() {} } };
    return React.createElement(ClientProvider, { value: session }, React.createElement(Cycle));
  };
  const app = await openApp(online, true, {
    Child: ClubScreen,
    rest(url) {
      if (url.pathname.endsWith('/club_memberships')) return [{ role: 'owner', joined_at: '2026-01-01', clubs: { id: clubId, name: 'Clube', slug: 'clube', archived_at: null, club_settings: null } }];
      if (!url.pathname.endsWith('/club_cycles') || url.searchParams.get('select')?.includes('description')) return [];
      return answer();
    },
  });
  t.after(app.close);
  const shown = () => {
    assert.ok(view);
    return { loaded: view.loaded, failed: view.failed, noCycleYet: view.noCycleYet, game: view.activeCycle?.game?.title ?? null };
  };
  const readAgain = () => act(async () => void (await app.current().queryClient.refetchQueries({ predicate: (query) => query.queryKey.includes('cycles') })));
  await app.until('the cycles', () => app.current().clubId === clubId && !!view?.loaded);
  assert.deepEqual(shown(), { loaded: true, failed: false, noCycleYet: true, game: null });

  const pending = Promise.withResolvers<Response>();
  answer = () => pending.promise;
  await act(async () => {
    void app.current().queryClient.refetchQueries({ predicate: (query) => query.queryKey.includes('cycles') });
    await tick();
  });
  await act(async () => {
    pending.resolve(Response.json({ message: 'boom 500' }, { status: 500 }));
    await tick();
  });
  await app.until('the failure', () => !!view?.failed);
  assert.deepEqual(shown(), { loaded: false, failed: true, noCycleYet: false, game: null });

  answer = async () => Response.json([active]);
  await act(() => app.current().refresh());
  await app.until('the game', () => !!view?.activeCycle);
  assert.deepEqual(shown(), { loaded: true, failed: false, noCycleYet: false, game: 'Hades' });

  answer = async () => Response.json({ message: 'boom 500' }, { status: 500 });
  await readAgain();
  assert.deepEqual(shown(), { loaded: true, failed: false, noCycleYet: false, game: 'Hades' });
});

test('a club known to have no cycles opens from its copy and shows the error once the read fails, even offline', async (t) => {
  const real = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', ((run: () => void, ms?: number, ...rest: []) => real(run, ms && ms >= 1_000 && ms <= 8_000 ? 1 : ms, ...rest)) as typeof setTimeout);
  const [{ useAppInternal }, { useClubCycle }] = await Promise.all([appProvider, import('../../apps/mobile/src/areas/club/use-club-cycle')]);
  const clubId = '33333333-3333-4333-8333-333333333333';
  let answer: Reply = async () => Response.json([]);
  let view: ReturnType<typeof useClubCycle> | null = null;
  const Cycle = () => {
    view = useClubCycle();
    return null;
  };
  const ClubScreen = () => {
    const { ready, userId, isDemo, sessionEpoch, dataClient } = useAppInternal();
    const session: ClientSession = { ready, userId, isDemo, sessionEpoch, dataClient, dataPort: () => null, newId: () => 'id', notify: { show() {}, dismiss() {} } };
    return React.createElement(ClientProvider, { value: session }, ready && userId ? React.createElement(Cycle) : null);
  };
  const app = await openApp(online, true, {
    Child: ClubScreen,
    rest(url) {
      if (url.pathname.endsWith('/club_memberships')) return [{ role: 'owner', joined_at: '2026-01-01', clubs: { id: clubId, name: 'Clube', slug: 'clube', archived_at: null, club_settings: null } }];
      if (!url.pathname.endsWith('/club_cycles') || url.searchParams.get('select')?.includes('description')) return [];
      return answer();
    },
  });
  t.after(app.close);
  const shown = () => ({ loaded: view?.loaded, failed: view?.failed, noCycleYet: view?.noCycleYet });
  await app.until('the empty club', () => !!view?.noCycleYet);

  const pending = Promise.withResolvers<Response>();
  answer = () => pending.promise;
  await act(async () => {
    for (const listener of network) listener({ isConnected: false });
    await tick();
  });
  const refreshed = app.current().refresh().catch((error: unknown) => error);
  await act(tick);
  assert.deepEqual(shown(), { loaded: true, failed: false, noCycleYet: true });
  await act(async () => {
    pending.reject(new TypeError('Network request failed'));
    assert.ok((await refreshed) instanceof Error);
  });
  await act(tick);
  assert.deepEqual(shown(), { loaded: false, failed: true, noCycleYet: false });
  await act(async () => {
    for (const listener of network) listener({ isConnected: true });
    await tick();
  });
});

test('a club switch that fails keeps the reread waiting for the connection', async (t) => {
  const { useAppInternal } = await appProvider;
  const clubs = ['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
  let answer: Reply = async () => Response.json({ message: 'boom' }, { status: 500 });
  const Screen = () => {
    useAppInternal();
    return null;
  };
  const app = await openApp(online, true, {
    Child: Screen,
    rest(url) {
      const asked = url.searchParams.get('club_id');
      if (url.pathname.endsWith('/club_memberships')) return clubs.filter((id) => !asked || asked === `eq.${id}`).map((id, index) => ({ role: 'owner', joined_at: `2026-01-0${index + 1}`, clubs: { id, name: `Clube ${index + 1}`, slug: `clube-${index + 1}`, archived_at: null, club_settings: null } }));
      if (!url.pathname.endsWith('/club_cycles') || url.searchParams.get('select')?.includes('description')) return [];
      return answer();
    },
  });
  t.after(app.close);
  await app.until('the open club', () => !!app.current().clubId);
  const opened = app.current().clubId;
  const other = clubs.find((id) => id !== opened)!;
  await act(async () => {
    await assert.rejects(app.current().selectClub(other));
  });
  assert.equal(app.current().clubId, opened);

  answer = async () => Response.json([{ id: 'c1', month: '2026-10', status: 'closed', game_id: 'g1', game: { id: 'g1', title: 'Hades' } }]);
  await act(async () => app.returnToForeground(online));
  await app.until('the months of the open club', () => app.current().months.includes('2026-10'));
  assert.equal(app.current().clubId, opened);
});

const refusedCycles: Reply = async () => Response.json({ message: 'boom' }, { status: 500 });
const hungCycles: Reply = () => new Promise(() => undefined);

for (const [label, failure] of [
  ['fails', refusedCycles],
  ['hangs', hungCycles],
] as const) {
  test(`a first opening whose cycles read ${label} opens the account, leaves the error to the club after one read and recovers by itself`, async (t) => {
    const real = globalThis.setTimeout;
    t.mock.method(globalThis, 'setTimeout', ((run: () => void, ms?: number, ...rest: []) => real(run, ms === REST_TIMEOUT_MS ? 20 : ms, ...rest)) as typeof setTimeout);
    const [{ useAppInternal }, { useClubCycle }] = await Promise.all([appProvider, import('../../apps/mobile/src/areas/club/use-club-cycle')]);
    const clubId = '33333333-3333-4333-8333-333333333333';
    let answer: Reply = failure;
    let reads = 0;
    let view: ReturnType<typeof useClubCycle> | null = null;
    const shown: string[] = [];
    const Cycle = () => {
      view = useClubCycle();
      shown.push(view.failed ? 'error' : view.loaded ? 'loaded' : 'waiting');
      return null;
    };
    const ClubScreen = () => {
      const { ready, userId, isDemo, sessionEpoch, dataClient } = useAppInternal();
      const session: ClientSession = { ready, userId, isDemo, sessionEpoch, dataClient, dataPort: () => null, newId: () => 'id', notify: { show() {}, dismiss() {} } };
      return React.createElement(ClientProvider, { value: session }, ready && userId ? React.createElement(Cycle) : null);
    };
    const app = await openApp(online, true, {
      Child: ClubScreen,
      rest(url) {
        if (url.pathname.endsWith('/club_memberships')) return [{ role: 'owner', joined_at: '2026-01-01', clubs: { id: clubId, name: 'Clube', slug: 'clube', archived_at: null, club_settings: null } }];
        if (!url.pathname.endsWith('/club_cycles') || url.searchParams.get('select')?.includes('description')) return [];
        reads += 1;
        return answer();
      },
    });
    t.after(app.close);
    await app.until('the club screen', () => shown.length > 0);
    assert.equal(app.current().error, null);
    assert.deepEqual(app.current().clubs.map((club) => club.name), ['Clube']);
    assert.equal(app.current().clubId, clubId);
    assert.deepEqual([...new Set(shown)], ['error']);
    assert.equal(reads, 1);

    answer = async () => Response.json([{ id: 'c1', month: '2026-10', status: 'closed', game_id: 'g1', game: { id: 'g1', title: 'Hades' } }]);
    await act(async () => app.returnToForeground(online));
    await app.until('the cycles', () => !!view?.loaded && app.current().months.includes('2026-10'));
    assert.equal(view!.failed, false);
    assert.equal(app.current().activeMonth, '2026-10');

    await act(async () => app.current().signOut());
    await app.until('the sign-out', () => app.current().userId === null);
    assert.deepEqual(app.view(), signedOut);
  });
}

test('the Cloudflare app opened offline signs in once the API answers', async () => {
  const app = await openApp(offline);
  await app.resume(online);
  await app.until('the sign-in', () => app.current().userId === USER);
  await act(tick);
  assert.equal(app.current().error, null);
  assert.equal(app.current().sessionEpoch, 1);
  assert.equal(app.view().token, 'rotated-refresh');
  await app.close();
});

test('a revoked session answered after the Cloudflare app entered the demo leaves the demo open', async () => {
  const app = await openApp(offline);
  const answer = Promise.withResolvers<Response>();
  await act(async () => app.returnToForeground(() => answer.promise));
  await act(async () => app.current().enterDemo());
  assert.equal(app.current().isDemo, true);
  await act(async () => {
    answer.resolve(await revoked());
    await app.auth.getAccessToken();
    await tick();
  });
  await act(tick);
  assert.equal(app.current().isDemo, true);
  assert.equal(app.view().token, null);
  await app.close();
});

for (const [label, recheck] of [
  ['a renewal', (app: OpenApp, reply: Reply) => app.returnToForeground(reply)],
  ['another try from the retry screen', (app: OpenApp, reply: Reply) => {
    app.answer(reply);
    void app.current().recheckSession();
  }],
] as const) {
  test(`${label} answered after the Cloudflare app entered the demo keeps the demo, and leaving it opens the account`, async () => {
    const app = await openApp(offline);
    const answer = Promise.withResolvers<Response>();
    await act(async () => recheck(app, () => answer.promise));
    await act(async () => app.current().enterDemo());
    await act(async () => {
      answer.resolve(await online());
      await app.auth.getAccessToken();
      await tick();
    });
    await act(tick);
    assert.deepEqual([app.current().isDemo, app.current().userId], [true, 'demo-user']);
    await act(async () => app.current().signOut());
    await app.until('the account', () => app.current().userId === USER);
    assert.equal(app.current().isDemo, false);
    await app.close();
  });
}

test('the first renewal answered after the Cloudflare app entered the demo keeps the demo', async () => {
  const answer = Promise.withResolvers<Response>();
  const app = await openApp(() => answer.promise, true, { waits: false });
  await act(async () => app.current().enterDemo());
  await act(async () => {
    answer.resolve(await online());
    await app.auth.getAccessToken();
    await tick();
  });
  await act(tick);
  assert.deepEqual([app.current().isDemo, app.current().userId], [true, 'demo-user']);
  await app.close();
});

test('a sign-in made in the demo while the first renewal hangs opens the account', async () => {
  const app = await openApp(() => new Promise(() => {}), true, { waits: false });
  await act(async () => app.current().enterDemo());
  await act(async () => void (await app.auth.exchangeCode('code', 'v'.repeat(43))));
  await app.until('the account', () => app.current().userId === USER);
  assert.equal(app.current().isDemo, false);
  await app.close();
});

test('leaving the demo without an account on the device goes to the login', async () => {
  const app = await openApp(offline, false);
  await act(async () => app.current().enterDemo());
  await act(async () => app.current().signOut());
  await act(tick);
  assert.deepEqual(app.view(), signedOut);
  await app.close();
});

for (const [label, recover] of [
  ['the slow renewal answers', async (_app: OpenApp, slow: PromiseWithResolvers<Response>) => slow.resolve(await online())],
  ['the member tries again', async (app: OpenApp) => {
    app.answer(online);
    await app.current().recheckSession();
  }],
  ['the app returns to the foreground', async (app: OpenApp) => app.returnToForeground(online)],
  ['the network returns', async (app: OpenApp) => app.reconnect(online)],
] as const) {
  test(`an open account whose renewal hangs says so once, holds the screens and fills them when ${label}`, async (t) => {
    shortenLimit(t);
    const realNow = Date.now;
    let later = 0;
    t.mock.method(Date, 'now', () => realNow() + later);
    let screens: string[] = [];
    let openScreens = () => {};
    const Screens = () => {
      const [open, setOpen] = React.useState(false);
      openScreens = () => setOpen(true);
      const read = { enabled: open, queryFn: () => harness.backend!.auth.getAccessToken() };
      const first = useQuery({ queryKey: ['first'], ...read });
      const second = useQuery({ queryKey: ['second'], ...read });
      screens = [first, second].map(({ status, fetchStatus }) => `${status} ${fetchStatus}`);
      return null;
    };
    const app = await openApp(online, true, { Child: Screens });
    t.after(app.close);
    await app.until('the sign-in', () => app.current().userId === USER);
    const epoch = app.current().sessionEpoch;

    later = 901_000;
    const slow = Promise.withResolvers<Response>();
    app.answer(() => slow.promise);
    await act(async () => openScreens());
    assert.deepEqual(screens, ['pending fetching', 'pending fetching']);
    await app.until('the notice', () => app.current().sessionUnavailable);
    await act(aMomentLater);
    assert.equal(app.current().userId, USER);
    assert.equal(app.current().error, null);
    assert.deepEqual(screens, ['pending paused', 'pending paused']);

    await act(async () => recover(app, slow));
    await app.until('the screens', () => screens.every((screen) => screen === 'success idle'));
    assert.deepEqual([app.current().sessionUnavailable, app.current().userId, app.current().sessionEpoch], [false, USER, epoch]);
  });
}

test('an open account whose renewal is refused after hanging goes to the login', async (t) => {
  shortenLimit(t);
  const realNow = Date.now;
  let later = 0;
  t.mock.method(Date, 'now', () => realNow() + later);
  const app = await openApp(online);
  t.after(app.close);
  await app.until('the sign-in', () => app.current().userId === USER);
  later = 901_000;
  const slow = Promise.withResolvers<Response>();
  app.answer(() => slow.promise);
  await act(async () => void app.auth.getAccessToken().catch(() => null));
  await app.until('the notice', () => app.current().sessionUnavailable);
  await act(async () => slow.resolve(await revoked()));
  await app.until('the sign-out', () => !app.current().sessionUnavailable);
  assert.deepEqual(app.view(), signedOut);
});

test('signing out while the server hangs leaves the account at once, says it was not confirmed and keeps a new sign-in', async (t) => {
  const answer = Promise.withResolvers<Response>();
  harness.logout = () => answer.promise;
  t.after(() => Object.assign(harness, { logout: confirmed }));
  const app = await openApp(online);
  t.after(app.close);
  await app.until('the sign-in', () => app.current().userId === USER);
  let leaving: Promise<void> | undefined;
  await act(async () => {
    leaving = app.current().signOut();
    await tick();
  });
  await app.until('the login', () => app.current().userId === null);
  assert.deepEqual(app.view(), signedOut);

  await act(async () => void (await app.auth.exchangeCode('code', 'v'.repeat(43))));
  await app.until('the new sign-in', () => app.current().userId === USER);
  await act(async () => {
    answer.resolve(await unavailable());
    await assert.rejects(leaving!, { message: AUTH_MESSAGES.signOutUnconfirmed });
  });
  await act(tick);
  assert.equal(app.current().userId, USER);
  assert.equal(app.view().token, 'signed-in-refresh');
});

test('a renewal answered in the same instant as the sign-out does not bring the account back while the device is slow', async (t) => {
  const app = await openApp(online);
  t.after(app.close);
  await app.until('the sign-in', () => app.current().userId === USER);
  const erased = Promise.withResolvers<void>();
  t.mock.method(storage, 'removeItem', async (key: string) => {
    await erased.promise;
    saved.delete(key);
  });
  let leaving: Promise<void> | undefined;
  await act(async () => {
    await app.auth.getAccessToken({ forceRefresh: true });
    leaving = app.current().signOut();
    await tick();
  });
  await act(tick);
  assert.equal(app.current().userId, null);
  await act(async () => {
    erased.resolve();
    await leaving;
  });
  await act(tick);
  assert.deepEqual(app.view(), signedOut);
});

test('a sign-in that lands while the Cloudflare app rechecks a failed restore keeps the new session', async () => {
  const app = await openApp(offline);
  const answer = Promise.withResolvers<Response>();
  await act(async () => app.returnToForeground(() => answer.promise));
  await act(async () => void (await app.auth.exchangeCode('code', 'v'.repeat(43))));
  await act(async () => {
    answer.resolve(await revoked());
    await tick();
  });
  await app.until('the sign-in', () => app.current().userId === USER);
  await act(tick);
  assert.equal(app.current().userId, USER);
  assert.equal(app.view().token, 'signed-in-refresh');
  await app.close();
});

test('the Cloudflare app recovers when connectivity returns without leaving the app', async () => {
  const app = await openApp(offline);
  try {
    await act(async () => app.reconnect(online));
    await app.until('network recovery', () => app.current().userId === USER);
    assert.equal(app.current().error, null);
    assert.equal(app.current().sessionEpoch, 1);
    assert.equal(app.view().token, 'rotated-refresh');
    await act(async () => app.auth.signOut());
    await app.until('logout', () => app.current().userId === null);
    assert.deepEqual(app.view(), signedOut);
  } finally {
    await app.close();
  }
});

test('the Cloudflare app clears cached data on startup with a missing or revoked token', async () => {
  for (const stored of [true, false]) {
    const app = await openApp(stored ? revoked : offline, stored);
    assert.deepEqual(app.view(), signedOut);
    await app.close();
  }
});

test('the Cloudflare app restores a valid session on startup', async () => {
  const app = await openApp(online);
  assert.equal(app.current().userId, USER);
  assert.equal(app.view().token, 'rotated-refresh');
  await app.close();
});

test('an obsolete refresh cannot clear the cache while a new login is saving its token', async () => {
  const app = await openApp(offline);
  const respond = Promise.withResolvers<Response>();
  const writing = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const save = storage.setItem;
  storage.setItem = async (key, value) => {
    writing.resolve();
    await finish.promise;
    await save(key, value);
  };
  try {
    await act(async () => app.returnToForeground(() => respond.promise));
    const pending = assert.rejects(app.auth.session(), { code: 'superseded' });
    const login = app.auth.exchangeCode('code', 'v'.repeat(43));
    await writing.promise;
    await act(async () => {
      respond.resolve(await online());
      await pending;
      await tick();
    });
    const beforeCommit = app.view();
    await act(async () => {
      finish.resolve();
      await login;
    });
    await app.until('concurrent login', () => app.current().userId === USER);
    assert.deepEqual(beforeCommit, kept('Não foi possível conectar. Tente novamente.'));
    assert.equal(app.view().token, 'signed-in-refresh');
  } finally {
    finish.resolve();
    storage.setItem = save;
    await app.close();
  }
});

test('a sign-in during startup survives the failure of the original refresh', async () => {
  const requested = Promise.withResolvers<void>();
  const refresh = Promise.withResolvers<Response>();
  const opening = openApp(() => {
    requested.resolve();
    return refresh.promise;
  });
  await requested.promise;
  assert.ok(harness.backend);
  await harness.backend.auth.exchangeCode('code', 'v'.repeat(43));
  refresh.reject(new TypeError('Network request failed'));
  const app = await opening;
  assert.equal(app.current().userId, USER);
  assert.equal(app.view().token, 'signed-in-refresh');
  assert.equal(app.current().error, null);
  await app.close();
});

test('the Cloudflare app whose renewal hangs keeps the session and opens the account on another try', async (t) => {
  shortenLimit(t);
  const app = await openApp(() => new Promise(() => {}));
  t.after(app.close);
  assert.deepEqual(app.view(), kept('Não foi possível restaurar sua sessão.'));
  await act(async () => app.current().recheckSession());
  assert.deepEqual(app.view(), kept('Não foi possível restaurar sua sessão.'));
  app.answer(online);
  await act(aMomentLater);
  await act(async () => app.current().recheckSession());
  await app.until('the sign-in', () => app.current().userId === USER);
  await act(tick);
  assert.equal(app.current().sessionUnavailable, false);
  assert.equal(app.current().error, null);
  assert.equal(app.current().sessionEpoch, 1);
});

test('the Cloudflare app opens by itself when the slow renewal answers after the limit', async (t) => {
  shortenLimit(t);
  const slow = Promise.withResolvers<Response>();
  const app = await openApp(() => slow.promise);
  t.after(app.close);
  assert.equal(app.current().sessionUnavailable, true);
  await act(async () => slow.resolve(await online()));
  await app.until('the sign-in', () => app.current().userId === USER);
  assert.equal(app.current().sessionUnavailable, false);
  assert.equal(app.view().token, 'rotated-refresh');
});

test('the Cloudflare app goes to the login when the slow renewal ends in a refusal', async (t) => {
  shortenLimit(t);
  const slow = Promise.withResolvers<Response>();
  const app = await openApp(() => slow.promise);
  t.after(app.close);
  await act(async () => slow.resolve(await revoked()));
  await app.until('the sign-out', () => !app.current().sessionUnavailable);
  assert.deepEqual(app.view(), signedOut);
});

const GAME = '44444444-4444-4444-8444-444444444444';
const OTHER_GAME = '55555555-5555-4555-8555-555555555555';
const queueKey = (gameId: string) => `@clube-do-jogo/notes-pending-queue/${USER}/${gameId}`;
type NoteRow = { id: string; user_id: string; game_id: string; body: string; image_data_url: null; created_at: string; updated_at: string };

function noteServer() {
  const rows = new Map<string, NoteRow>();
  const writes: string[] = [];
  let before: (() => Promise<void>) | null = null;
  return {
    rows,
    writes,
    beforeWrite(step: typeof before) {
      before = step;
    },
    rest(url: URL, init?: RequestInit): unknown[] | Promise<Response> {
      if (!url.pathname.endsWith('/game_notes')) return [];
      const is = (column: string) => url.searchParams.get(column)?.replace(/^eq\./, '');
      const found = [...rows.values()].filter((row) => (['id', 'game_id', 'updated_at'] as const).every((column) => !is(column) || row[column] === is(column)));
      if (!init?.method || init.method === 'GET') return found;
      return (async () => {
        const row = JSON.parse(String(init.body)) as NoteRow;
        writes.push(`${init.method} ${row.body}`);
        await before?.();
        if (init.method === 'PATCH') {
          for (const old of found) rows.set(old.id, { ...old, ...row });
          return Response.json(found.map((old) => rows.get(old.id)));
        }
        if (rows.has(row.id)) return Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
        rows.set(row.id, row);
        return Response.json(row, { status: 201 });
      })();
    },
  };
}

function pendingNote(id: string, gameId: string, body: string, edit?: { expectedUpdatedAt: string }) {
  const createdAt = '2026-12-20T10:00:00.000Z';
  return { note: { id, userId: USER, gameId, body, createdAt, updatedAt: edit ? '2026-12-20T11:00:00.000Z' : createdAt }, origin: edit ? 'update' : 'create', ...edit, generation: 0 };
}

async function openWithNotes(t: TestContext, server: ReturnType<typeof noteServer>, queues: Record<string, unknown[]>, stored: Record<string, string> = {}) {
  const { NotesOutbox } = await import('../../apps/mobile/src/state/notes-outbox');
  const app = await openApp(online, true, {
    Child: NotesOutbox,
    rest: server.rest,
    keep: { ...stored, ...Object.fromEntries(Object.entries(queues).map(([gameId, notes]) => [queueKey(gameId), JSON.stringify(notes)])) },
  });
  t.after(app.close);
  await app.until('the sign-in', () => app.current().userId === USER && app.current().ready);
  return app;
}

const settle = async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) await act(tick);
};

test('notes left in the queue of any game are sent when the app opens, without the notes screen', async (t) => {
  const server = noteServer();
  const app = await openWithNotes(t, server, { [GAME]: [pendingNote('n1', GAME, 'um')], [OTHER_GAME]: [pendingNote('n2', OTHER_GAME, 'dois')] });
  await app.until('both notes', () => server.rows.size === 2);
  await settle();
  assert.deepEqual(server.writes.toSorted(), ['POST dois', 'POST um']);
  assert.equal(saved.has(queueKey(GAME)) || saved.has(queueKey(OTHER_GAME)), false);
});

test('a note sent from another screen stays in the saved copy the notes screen shows offline', async (t) => {
  const { notesCacheKey, parseNotesCache, serializeNotesCache } = await import('../../apps/mobile/src/state/notes-offline-cache');
  const game = `${GAME}-copy`;
  const copyKey = notesCacheKey(USER, false, 1, game, null);
  const older = { ...pendingNote('n0', game, 'antiga').note, createdAt: '2026-12-19T10:00:00.000Z' };
  const server = noteServer();
  const app = await openWithNotes(t, server, { [game]: [pendingNote('n1', game, 'nova')] }, { [copyKey]: serializeNotesCache([older], '2026-12-19T11:00:00.000Z') });
  await app.until('the note', () => server.rows.size === 1 && !saved.has(queueKey(game)));
  await settle();
  assert.deepEqual(parseNotesCache(saved.get(copyKey) ?? null, { gameId: game, userId: USER })?.notes.map((note) => note.body), ['antiga', 'nova']);
});

for (const [label, wake] of [
  ['the system reports the network is back', (app: Awaited<ReturnType<typeof openApp>>) => app.reconnect()],
  ['the app returns to the foreground', (app: Awaited<ReturnType<typeof openApp>>) => { app.leave(); app.returnToForeground(); }],
] as const) {
  test(`a note that could not be sent goes out once when ${label}`, async (t) => {
    const server = noteServer();
    server.beforeWrite(() => Promise.reject(new TypeError('Network request failed')));
    const game = `${GAME}-${label.length}`;
    const app = await openWithNotes(t, server, { [game]: [pendingNote('n1', game, 'sem rede')] });
    await app.until('the failed send', () => server.writes.length === 1);
    await settle();
    assert.equal(server.rows.size, 0);

    const reply = Promise.withResolvers<void>();
    server.beforeWrite(() => reply.promise);
    await act(async () => wake(app));
    await app.until('the new send', () => server.writes.length === 2);
    await act(async () => wake(app));
    await settle();
    await act(async () => reply.resolve());
    await app.until('the empty queue', () => !saved.has(queueKey(game)));
    await settle();
    assert.deepEqual(server.writes, ['POST sem rede', 'POST sem rede']);
    assert.equal(server.rows.get('n1')?.body, 'sem rede');
  });
}

test('an edit written offline does not replace a newer edit from another device', async (t) => {
  const server = noteServer();
  const game = `${GAME}-edit`;
  const newer = '2026-12-20T12:00:00.000Z';
  server.rows.set('n1', { id: 'n1', user_id: USER, game_id: game, body: 'do outro aparelho', image_data_url: null, created_at: '2026-12-20T10:00:00.000Z', updated_at: newer });
  const app = await openWithNotes(t, server, { [game]: [pendingNote('n1', game, 'daqui', { expectedUpdatedAt: '2026-12-20T10:00:00.000Z' })] });
  await app.until('the refused edit', () => server.writes.length === 1);
  await settle();
  await act(async () => app.reconnect());
  await act(async () => { app.leave(); app.returnToForeground(); });
  await settle();
  assert.deepEqual(server.writes, ['PATCH daqui']);
  assert.equal(server.rows.get('n1')?.body, 'do outro aparelho');
  assert.match(saved.get(queueKey(game)) ?? '', /daqui/);
});

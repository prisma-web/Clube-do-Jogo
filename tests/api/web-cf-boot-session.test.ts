import assert from 'node:assert/strict';
import { afterEach, mock, test, type TestContext } from 'node:test';
import { CF_AUTH_SAME_WAKE_MS, CF_AUTH_SIGN_OUT_MS, CF_AUTH_TIMEOUT_MS } from '@clube-do-jogo/data';
import { AUTH_MESSAGES } from '@clube-do-jogo/domain';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createRequire } from 'node:module';
import type { WebCfPorts } from '../../apps/web/src/lib/cf-ports';

process.env.NEXT_PUBLIC_CF_API_URL = 'https://api.clube.test/';
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';

const USER = '11111111-1111-4111-8111-111111111111';
const CLUBS_KEY = 'clube-do-jogo:clubs';
const PENDING_SIGN_OUT = 'clube-do-jogo:cf-sign-out-pending';
const QUERIES_KEY = `clube-do-jogo:queries:${USER}`;
const CLUB_STATE_KEY = 'clube-do-jogo:club-state:club-1';

type Reply = () => Promise<Response>;
const offline: Reply = () => Promise.reject(new TypeError('Failed to fetch'));
const unavailable: Reply = async () => Response.json({ error: 'unavailable' }, { status: 503 });
const revoked: Reply = async () => Response.json({ error: 'invalid_refresh_token' }, { status: 401 });
const signedIn: Reply = async () =>
  Response.json({ access_token: 'access-1', token_type: 'bearer', expires_in: 900, user: { id: USER, email: 'ana@example.com' } });

class Storage {
  readonly items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, String(value));
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

class IdleSocket {
  onopen = null;
  onmessage = null;
  onclose = null;
  onerror = null;
  send() {}
  close() {}
}

const doc = Object.assign(new EventTarget(), {
  nodeType: 9,
  activeElement: null,
  visibilityState: 'visible',
  cookie: '',
  documentElement: { dataset: {} as Record<string, string>, style: {}, removeAttribute() {} },
  querySelector: () => null,
});
const win = Object.assign(new EventTarget(), {
  document: doc,
  HTMLIFrameElement: class {},
  event: undefined,
  location: { pathname: '/inicio', search: '', hash: '', href: 'https://clube.test/inicio' },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
});
const session = new Storage();
const local = new Storage();
Object.assign(win, { sessionStorage: session, localStorage: local });
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  React,
  window: win,
  document: doc,
  sessionStorage: session,
  localStorage: local,
  WebSocket: IdleSocket,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
});

const OFFLINE_MESSAGE = 'Não foi possível conectar. Tente novamente.';
const RESTORE_MESSAGE = 'Não foi possível restaurar sua sessão.';
const toasts: string[] = [];
const sessionToasts = () => toasts.filter((message) => message === OFFLINE_MESSAGE || message === RESTORE_MESSAGE);
const harness: { ports: WebCfPorts | null; path: string } = { ports: null, path: '/inicio' };
const confirmed: Reply = async () => new Response(null, { status: 204 });
const net: { refresh: Reply; refreshes: number; memberships: Reply; logout: Reply } = { refresh: offline, refreshes: 0, memberships: async () => Response.json([]), logout: confirmed };

const { createWebCfPorts } = await import('../../apps/web/src/lib/cf-ports');
mock.module('../../apps/web/src/lib/cf-ports.ts', {
  exports: { createWebCfPorts, webCf: () => harness.ports },
});
const inert: object = new Proxy(() => inert, { get: (_target, key) => (key === 'then' ? undefined : inert), apply: () => inert });
const supabase = new Proxy({ auth: new Proxy({ getSession: () => new Promise(() => {}) }, { get: (target, key) => Reflect.get(target, key) ?? inert }) }, { get: (target, key) => Reflect.get(target, key) ?? inert });
mock.module('@supabase/ssr', { exports: { createBrowserClient: () => supabase } });
mock.module('next/navigation', {
  exports: {
    usePathname: () => harness.path,
    useRouter: () => ({ push() {}, replace() {}, back() {}, prefetch() {} }),
    useSearchParams: () => new URLSearchParams(),
  },
});
mock.module('../../apps/web/src/components/ui/toast.tsx', {
  exports: {
    useToast: () => toastApi,
    ToastProvider: ({ children }: { children: React.ReactNode }) => children,
  },
});
const toastApi = {
  show: (options: { message: string; tone?: string }) => {
    if (options.tone === 'error') toasts.push(options.message);
    return 0;
  },
  dismiss() {},
};

const [{ ClubProvider, useClub }, { AppProvider, useAppPick }] = await Promise.all([
  import('../../apps/web/src/components/club-provider'),
  import('../../apps/web/src/components/app-provider'),
]);

const { retryWebSession } = await import('../../apps/web/src/lib/web-session');
const { webQueryClient } = await import('../../apps/web/src/lib/query-client');
const shared = createRequire(import.meta.url);
const { onlineManager, QueryClient, QueryClientProvider, useQuery } = shared('@tanstack/react-query') as typeof import('@tanstack/react-query');
const { PERSISTED_CACHE, useBillingProducts, useInvitePreview } = shared('@clube-do-jogo/client') as typeof import('@clube-do-jogo/client');

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function seedCaches(clubs: unknown[]) {
  session.items.clear();
  local.items.clear();
  const saved = { savedAt: Date.now(), accountId: USER };
  local.setItem(CLUBS_KEY, JSON.stringify({ ...saved, value: clubs }));
  session.setItem(QUERIES_KEY, JSON.stringify({ timestamp: Date.now(), buster: `${PERSISTED_CACHE.version}:local`, clientState: { queries: [], mutations: [] } }));
  local.setItem(CLUB_STATE_KEY, JSON.stringify({ ...saved, value: { cycles: [], voteLimit: null } }));
}

const cachedKeys = () => ALL_CACHES.filter((key) => (key === QUERIES_KEY ? session : local).items.has(key));
const ALL_CACHES = [CLUBS_KEY, QUERIES_KEY, CLUB_STATE_KEY];
const signedOutCaches = () => [CLUBS_KEY, CLUB_STATE_KEY].filter((key) => local.items.has(key));

const open = new Set<() => Promise<void>>();
afterEach(async () => {
  for (const close of [...open]) await close();
});

async function openWeb(boot: Reply, clubs: unknown[] = [{ id: 'club-1', name: 'Clube', slug: 'clube', role: 'member' }], cookie = '', queryClient = new QueryClient(), Screen: () => null = () => null, stored: Record<string, string> = {}) {
  seedCaches(clubs);
  for (const [key, value] of Object.entries(stored)) local.setItem(key, value);
  doc.cookie = cookie;
  toasts.length = 0;
  net.refresh = boot;
  net.refreshes = 0;
  const ports = createWebCfPorts(
    { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' },
    {
      fetch: (async (input: RequestInfo | URL) => {
        const path = new URL(String(input)).pathname;
        if (path === '/v1/auth/logout') return net.logout();
        if (path === '/v1/auth/refresh') {
          net.refreshes += 1;
          return net.refresh();
        }
        return path.endsWith('/club_memberships') ? net.memberships() : Response.json([]);
      }) as typeof fetch,
    },
  );
  harness.ports = ports;
  let club: ReturnType<typeof useClub> | null = null;
  let app: Pick<ReturnType<typeof useAppPick<'user' | 'sessionKnown' | 'sessionUnavailable' | 'signOut'>>, 'user' | 'sessionKnown' | 'sessionUnavailable' | 'signOut'> | null = null;
  const Probe = () => {
    club = useClub();
    app = useAppPick('user', 'sessionKnown', 'sessionUnavailable', 'signOut');
    return React.createElement(Screen);
  };
  const root = createRoot({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} } as unknown as Element);
  await act(async () =>
    root.render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(ClubProvider, null, React.createElement(AppProvider, null, React.createElement(Probe))),
      ),
    ),
  );
  const close = async () => {
    if (!open.delete(close)) return;
    await act(async () => root.unmount());
    ports.auth.close();
    queryClient.clear();
  };
  open.add(close);
  const settle = async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) await act(tick);
  };
  await settle();
  return {
    settle,
    club: () => {
      assert.ok(club);
      return club;
    },
    app: () => {
      assert.ok(app);
      return app;
    },
    async fire(target: EventTarget, type: string, next: Reply) {
      net.refresh = next;
      await act(async () => void target.dispatchEvent(new Event(type)));
      await settle();
    },
    close,
  };
}

test('a new tab opens a club this browser knows while the membership list is still loading', async (t) => {
  t.after(() => Object.assign(harness, { path: '/inicio' }));
  t.after(() => Object.assign(net, { memberships: async () => Response.json([]) }));
  net.memberships = () => new Promise(() => {});
  harness.path = '/c/clube';
  const known = await openWeb(signedIn);
  assert.equal(known.club().clubId, 'club-1');
  assert.equal(known.club().loading, false);
  await known.close();

  harness.path = '/c/entrou-pelo-celular';
  const joined = await openWeb(signedIn);
  assert.equal(joined.club().club, null);
  assert.equal(joined.club().loading, true);
  await joined.close();

  net.memberships = async () => Response.json([]);
  const left = await openWeb(signedIn);
  assert.equal(left.club().club, null);
  assert.equal(left.club().loading, false);
  await left.close();

  harness.path = '/ranking';
  net.memberships = () => new Promise(() => {});
  const firstClub = await openWeb(signedIn, []);
  assert.deepEqual(firstClub.club().clubs, []);
  assert.equal(firstClub.club().loading, true);
  await firstClub.close();
});

for (const [label, failure, message] of [
  ['offline', offline, OFFLINE_MESSAGE],
  ['on a 503 reply', unavailable, RESTORE_MESSAGE],
] as const) {
  test(`the Cloudflare web opened ${label} keeps every cache, says so once and asks the API once per wake`, async () => {
    const web = await openWeb(failure);
    assert.deepEqual(cachedKeys(), ALL_CACHES);
    assert.equal(net.refreshes, 1);
    assert.deepEqual(sessionToasts(), [message]);
    assert.equal(web.app().sessionKnown, true);
    assert.equal(web.app().user, null);
    assert.equal(web.club().loading, false);
    assert.equal(web.club().accountId, null);
    assert.deepEqual(web.club().clubs, []);

    await web.fire(win, 'focus', failure);
    assert.equal(net.refreshes, 2);
    assert.deepEqual(sessionToasts(), [message]);
    assert.deepEqual(cachedKeys(), ALL_CACHES);

    await web.fire(win, 'online', signedIn);
    assert.equal(net.refreshes, 3);
    assert.equal(web.app().user?.id, USER);
    assert.equal(web.club().accountId, USER);
    assert.deepEqual(cachedKeys(), ALL_CACHES);

    await web.fire(win, 'online', signedIn);
    await web.fire(doc, 'visibilitychange', signedIn);
    assert.equal(net.refreshes, 3);
    await web.close();
  });
}

test('the Cloudflare web that boots offline signs out once the API rejects the session on reconnect', async () => {
  const web = await openWeb(offline);
  await web.fire(doc, 'visibilitychange', revoked);
  assert.equal(net.refreshes, 2);
  assert.deepEqual(signedOutCaches(), []);
  assert.equal(web.app().sessionKnown, true);
  assert.equal(web.app().user, null);
  assert.equal(web.club().accountId, null);
  await web.close();
});

test('the Cloudflare web clears club caches when the API rejects the session at boot', async () => {
  const web = await openWeb(revoked);
  assert.equal(net.refreshes, 1);
  assert.deepEqual(signedOutCaches(), []);
  assert.deepEqual(sessionToasts(), []);
  assert.equal(web.app().sessionKnown, true);
  assert.equal(web.app().user, null);
  await web.fire(win, 'online', signedIn);
  assert.equal(net.refreshes, 1);
  await web.close();
});

test('the Cloudflare web with a live session signs in with one refresh and no error', async () => {
  const web = await openWeb(signedIn);
  assert.equal(net.refreshes, 1);
  assert.equal(web.app().user?.id, USER);
  assert.equal(web.club().accountId, USER);
  assert.deepEqual(sessionToasts(), []);
  assert.ok(local.items.has(CLUBS_KEY));
  await web.close();
});

test('the Cloudflare web closed while offline stops asking the API', async () => {
  const web = await openWeb(offline);
  await web.close();
  await act(async () => void win.dispatchEvent(new Event('online')));
  await act(tick);
  assert.equal(net.refreshes, 1);
  assert.deepEqual(cachedKeys(), ALL_CACHES);
});

function shortenLimit(t: TestContext) {
  const real = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', ((run: () => void, ms?: number, ...rest: []) => real(run, ms === CF_AUTH_TIMEOUT_MS || ms === CF_AUTH_SIGN_OUT_MS ? 20 : ms, ...rest)) as typeof setTimeout);
}

const pastTheLimit = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

test('the Cloudflare web whose renewal hangs stops waiting, keeps the caches and recovers on another try', async (t) => {
  shortenLimit(t);
  const web = await openWeb(() => new Promise(() => {}));
  await pastTheLimit();
  assert.equal(web.app().sessionKnown, true);
  assert.equal(web.app().sessionUnavailable, true);
  assert.deepEqual(cachedKeys(), ALL_CACHES);
  net.refresh = signedIn;
  await act(() => new Promise<void>(resolve => setTimeout(resolve, CF_AUTH_SAME_WAKE_MS + 10)));
  await act(async () => retryWebSession());
  await web.settle();
  assert.equal(web.app().user?.id, USER);
  assert.equal(web.app().sessionUnavailable, false);
  assert.equal(web.club().accountId, USER);
  assert.equal(net.refreshes, 2);
  await web.close();
});

test('the Cloudflare web opens by itself when the slow renewal answers after the limit', async (t) => {
  shortenLimit(t);
  const slow = Promise.withResolvers<Response>();
  const web = await openWeb(() => slow.promise);
  await pastTheLimit();
  assert.equal(web.app().sessionUnavailable, true);
  slow.resolve(await signedIn());
  await web.settle();
  assert.equal(web.app().user?.id, USER);
  assert.equal(web.app().sessionUnavailable, false);
  assert.equal(net.refreshes, 1);
  await web.close();
});

test('the Cloudflare web signs out when the slow renewal ends in a refusal', async (t) => {
  shortenLimit(t);
  const slow = Promise.withResolvers<Response>();
  const web = await openWeb(() => slow.promise);
  await pastTheLimit();
  slow.resolve(await revoked());
  await web.settle();
  assert.equal(web.app().user, null);
  assert.equal(web.app().sessionUnavailable, false);
  assert.deepEqual(signedOutCaches(), []);
  await web.close();
});

test('a browser that knows its member leaves the message to the retry screen', async () => {
  const web = await openWeb(offline, undefined, 'clube-membro=1');
  assert.equal(web.app().sessionUnavailable, true);
  assert.deepEqual(sessionToasts(), []);
  await web.close();
});

test('an open account whose renewal hangs says so once, holds the screens and fills them when the session is back', async (t) => {
  shortenLimit(t);
  const realNow = Date.now;
  let later = 0;
  t.mock.method(Date, 'now', () => realNow() + later);
  const token = () => harness.ports!.auth.getAccessToken();
  const lateFailure = Promise.withResolvers<void>();
  const shop = { request: async () => (await token(), Response.json({ products: [] })) };
  let screens: string[] = [];
  let openScreens = () => {};
  const Screen = () => {
    const [open, setOpen] = React.useState(false);
    openScreens = () => setOpen(true);
    screens = [
      useQuery({ queryKey: ['screen', 'first'], enabled: open, queryFn: token }),
      useQuery({ queryKey: ['screen', 'fails late'], enabled: open, queryFn: () => token().catch((error) => lateFailure.promise.then(() => Promise.reject(error))) }),
      useInvitePreview('convite', open),
      useBillingProducts(open ? shop : null),
    ].map(({ status, fetchStatus }) => `${status} ${fetchStatus}`);
    return null;
  };
  const web = await openWeb(signedIn, undefined, 'clube-membro=1', webQueryClient(), Screen);
  assert.equal(web.app().user?.id, USER);

  later = 901_000;
  net.refresh = () => new Promise(() => {});
  net.memberships = offline;
  await act(async () => {
    openScreens();
    web.club().refresh();
  });
  assert.deepEqual(screens, Array(4).fill('pending fetching'));
  await pastTheLimit();
  await web.settle();
  assert.equal(web.app().sessionUnavailable, true);
  assert.equal(web.app().user?.id, USER);
  assert.deepEqual(toasts, []);
  assert.deepEqual(screens, ['pending paused', 'pending fetching', 'pending paused', 'pending paused']);

  net.refresh = signedIn;
  net.memberships = async () => Response.json([{ role: 'member', joined_at: '2026-01-01', clubs: { id: 'club-2', name: 'Outro clube', slug: 'outro', archived_at: null, club_settings: null } }]);
  t.after(() => Object.assign(net, { memberships: async () => Response.json([]) }));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, CF_AUTH_SAME_WAKE_MS + 10)));
  await act(async () => retryWebSession());
  await web.settle();
  assert.equal(web.app().sessionUnavailable, false);
  await act(async () => lateFailure.resolve());
  await web.settle();
  assert.deepEqual(screens, Array(4).fill('success idle'));
  assert.equal(onlineManager.isOnline(), true);
  assert.deepEqual(web.club().clubs.map(({ id }) => id), ['club-2']);
  await web.close();
});

for (const [label, left, user] of [
  ['opens the account that came after it', 'another-session', USER],
  ['finishes it', '', undefined],
] as const) {
  test(`opened offline with a sign-out left to finish, the page shows no account and, once the network returns, ${label}`, async () => {
    const web = await openWeb(offline, undefined, '', undefined, undefined, { [PENDING_SIGN_OUT]: left });
    assert.deepEqual([web.app().user, web.app().sessionKnown, web.app().sessionUnavailable], [null, true, false]);
    assert.equal(local.getItem(PENDING_SIGN_OUT), left);
    await web.fire(win, 'online', signedIn);
    assert.equal(web.app().user?.id, user);
    assert.equal(local.getItem(PENDING_SIGN_OUT), null);
    await web.close();
  });
}

test('opened offline, the page says the session is unavailable once another tab finishes the sign-out and the network is still out', async () => {
  const web = await openWeb(offline, undefined, '', undefined, undefined, { [PENDING_SIGN_OUT]: '' });
  assert.deepEqual([web.app().sessionKnown, web.app().sessionUnavailable], [true, false]);
  local.removeItem(PENDING_SIGN_OUT);
  await web.fire(win, 'focus', offline);
  assert.equal(web.app().sessionUnavailable, true);
  await web.fire(win, 'online', signedIn);
  assert.equal(web.app().user?.id, USER);
  await web.close();
});

test('a sign-out the browser cannot remember says it failed, because a reload opens the account again', async (t) => {
  t.after(() => Object.assign(net, { logout: confirmed }));
  const web = await openWeb(signedIn);
  net.logout = offline;
  t.mock.method(local, 'setItem', () => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  await act(async () => {
    await assert.rejects(web.app().signOut(), { message: AUTH_MESSAGES.signOutFailed });
  });
  await web.close();
});

test('signing out while the server hangs leaves the account here, says it was not confirmed and stays out after a reload', async (t) => {
  shortenLimit(t);
  t.after(() => Object.assign(net, { logout: confirmed }));
  const web = await openWeb(signedIn);
  net.logout = () => new Promise(() => {});
  await act(async () => {
    await assert.rejects(web.app().signOut(), { message: AUTH_MESSAGES.signOutUnconfirmed });
  });
  await web.settle();
  assert.equal(web.app().user, null);
  assert.deepEqual(toasts, [AUTH_MESSAGES.signOutUnconfirmed]);
  await web.close();

  const pending = local.getItem(PENDING_SIGN_OUT);
  net.logout = confirmed;
  const reloaded = await openWeb(signedIn, undefined, '', undefined, undefined, { [PENDING_SIGN_OUT]: pending ?? '' });
  assert.equal(reloaded.app().user, null);
  assert.equal(net.refreshes, 1);
  assert.equal(local.getItem(PENDING_SIGN_OUT), null);
  await reloaded.close();
});

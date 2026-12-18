import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createRequire } from 'node:module';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
process.env.NEXT_PUBLIC_CATALOG_EDGE_URL = 'https://edge.clube.test';
delete process.env.NEXT_PUBLIC_CF_API_URL;
delete process.env.NEXT_PUBLIC_NEON_DATA_API_URL;

const EDGE_DISCOVER = 'https://edge.clube.test/v1/catalog/discover';
const MEMBER = '11111111-1111-4111-8111-111111111111';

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

const doc = Object.assign(new EventTarget(), {
  nodeType: 9,
  activeElement: null,
  visibilityState: 'visible',
  documentElement: { dataset: {} as Record<string, string>, style: {}, removeAttribute() {} },
  querySelector: () => null,
});
const win = Object.assign(new EventTarget(), {
  document: doc,
  HTMLIFrameElement: class {},
  event: undefined,
  location: { pathname: '/explorar', search: '', hash: '', href: 'https://clube.test/explorar' },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
});
Object.assign(win, { sessionStorage: new Storage(), localStorage: new Storage() });
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  React,
  window: win,
  document: doc,
  sessionStorage: (win as unknown as { sessionStorage: Storage }).sessionStorage,
  localStorage: (win as unknown as { localStorage: Storage }).localStorage,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
});

const requests: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.startsWith(EDGE_DISCOVER) || url.startsWith('/api/discover')) {
    requests.push(url.split('?')[0]);
    return Response.json({ items: [], hasMore: false });
  }
  return Response.json(null);
}) as typeof fetch;

type AuthListener = (event: string, session: { user: { id: string; email: string } } | null) => void;
const listeners = new Set<AuthListener>();
const inert: object = new Proxy(() => inert, { get: (_target, key) => (key === 'then' ? undefined : inert), apply: () => inert });
const auth = {
  getSession: () => new Promise(() => {}),
  onAuthStateChange(listener: AuthListener) {
    listeners.add(listener);
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
  },
};
const supabase = new Proxy({ auth: new Proxy(auth, { get: (target, key) => Reflect.get(target, key) ?? inert }) }, { get: (target, key) => Reflect.get(target, key) ?? inert });
mock.module('@supabase/ssr', { exports: { createBrowserClient: () => supabase } });
mock.module('next/navigation', {
  exports: {
    usePathname: () => '/explorar',
    useRouter: () => ({ push() {}, replace() {}, back() {}, prefetch() {} }),
    useSearchParams: () => new URLSearchParams(),
  },
});
mock.module('../../apps/web/src/components/ui/toast.tsx', {
  exports: {
    useToast: () => ({ show: () => 0, dismiss() {} }),
    ToastProvider: ({ children }: { children: React.ReactNode }) => children,
  },
});

const [{ ClubProvider }, { AppProvider }] = await Promise.all([
  import('../../apps/web/src/components/club-provider'),
  import('../../apps/web/src/components/app-provider'),
]);
const shared = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = shared('@tanstack/react-query') as typeof import('@tanstack/react-query');
const { useClientSession } = shared('@clube-do-jogo/client') as typeof import('@clube-do-jogo/client');

const root = createRoot({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} } as unknown as Element);
const queryClient = new QueryClient();
const settle = async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
};

after(async () => {
  await act(async () => root.unmount());
  queryClient.clear();
});

async function emit(event: string, userId: string | null) {
  await act(async () => {
    for (const listener of [...listeners]) listener(event, userId ? { user: { id: userId, email: 'ana@example.com' } } : null);
  });
  await settle();
}

async function mount() {
  let session: ReturnType<typeof useClientSession> | null = null;
  const Probe = () => {
    session = useClientSession();
    return null;
  };
  await act(async () =>
    root.render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(ClubProvider, null, React.createElement(AppProvider, null, React.createElement(Probe))),
      ),
    ),
  );
  await settle();
  return () => {
    assert.ok(session);
    return session;
  };
}

async function discoverGoesTo(session: ReturnType<typeof useClientSession>) {
  requests.length = 0;
  await session.dataClient.readDiscoveryPage({ userId: session.userId ?? '', isDemo: session.isDemo, source: 'popular', offset: 0, limit: 24 });
  assert.equal(requests.length, 1);
  return requests[0];
}

test('the web DataClient reads discover from the edge only while a known visitor, across sign-in and sign-out', async () => {
  const session = await mount();
  assert.equal(session().ready, false);
  assert.equal(await discoverGoesTo(session()), '/api/discover');

  await emit('INITIAL_SESSION', null);
  assert.equal(session().ready, true);
  assert.equal(session().userId, null);
  assert.equal(await discoverGoesTo(session()), EDGE_DISCOVER);

  await emit('SIGNED_IN', MEMBER);
  assert.equal(session().userId, MEMBER);
  assert.equal(await discoverGoesTo(session()), '/api/discover');

  await emit('SIGNED_OUT', null);
  assert.equal(session().userId, null);
  assert.equal(await discoverGoesTo(session()), EDGE_DISCOVER);
});

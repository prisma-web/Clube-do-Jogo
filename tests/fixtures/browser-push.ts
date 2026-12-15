export const SITE = 'https://clube.test';
export const API = 'https://api.clube.test';
export const ANA = '11111111-1111-4111-8111-111111111111';
export const BRUNO = '22222222-2222-4222-8222-222222222222';

const bytes = (key: string) => Uint8Array.from(Buffer.from(key, 'base64url')).buffer;
export const CURRENT_KEY = Buffer.from(`\u0004${'current-key'.repeat(5)}`).toString('base64url');
export const OLD_KEY = Buffer.from(`\u0004${'retired-key'.repeat(5)}`).toString('base64url');

type Call = { method: string; path: string; body: unknown; authorization: string | null };

export function installBrowser() {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = CURRENT_KEY;
  const state = {
    permission: 'granted' as NotificationPermission,
    subscription: null as ReturnType<typeof subscriptionWith> | null,
    made: 0,
    refuses: false,
    dropped: [] as string[],
    calls: [] as Call[],
    owned: true,
    status: 200,
    storage: new Map<string, string>(),
  };

  function subscriptionWith(key: string | null, endpoint: string) {
    return {
      endpoint,
      options: { applicationServerKey: key === null ? null : bytes(key), userVisibleOnly: true },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'p256dh', auth: 'auth' } }),
      async unsubscribe() {
        state.dropped.push(endpoint);
        if (state.subscription?.endpoint === endpoint) state.subscription = null;
        return true;
      },
    };
  }

  const registration = {
    pushManager: {
      getSubscription: async () => state.subscription,
      async subscribe({ applicationServerKey }: { applicationServerKey: Uint8Array }) {
        if (state.subscription) throw new DOMException('a subscription with a different applicationServerKey already exists', 'InvalidStateError');
        if (state.refuses) throw new DOMException('the push service is unreachable', 'AbortError');
        state.made += 1;
        state.subscription = subscriptionWith(Buffer.from(applicationServerKey).toString('base64url'), `https://fcm.googleapis.com/fcm/send/new-${state.made}`);
        return state.subscription;
      },
    },
  };
  const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  define('navigator', { serviceWorker: { getRegistration: async () => registration, register: async () => registration, ready: Promise.resolve(registration) } });
  define('Notification', { get permission() { return state.permission; } });
  define('localStorage', { getItem: (key: string) => state.storage.get(key) ?? null, setItem: (key: string, value: string) => void state.storage.set(key, value), removeItem: (key: string) => void state.storage.delete(key) });
  define('window', { PushManager: class {}, atob, localStorage: globalThis.localStorage });
  define('location', new URL(`${SITE}/jogos`));
  define('document', { baseURI: `${SITE}/jogos` });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (path === `${API}/v1/auth/refresh`) return Response.json({ access_token: 'access', expires_in: 900, user: { id: ANA } });
    state.calls.push({
      method: init?.method ?? 'GET',
      path,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      authorization: new Headers(init?.headers).get('authorization'),
    });
    return Response.json(path.includes('/status') ? { owned: state.owned } : { ok: true }, { status: state.status });
  }) as typeof fetch;

  return {
    state,
    reset() {
      Object.assign(state, { permission: 'granted', subscription: null, made: 0, refuses: false, dropped: [], calls: [], owned: true, status: 200 });
      state.storage.clear();
    },
    holds(key: string | null, endpoint = 'https://fcm.googleapis.com/fcm/send/kept') {
      state.subscription = subscriptionWith(key, endpoint);
      return endpoint;
    },
  };
}

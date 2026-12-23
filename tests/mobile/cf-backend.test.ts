import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mock, test } from 'node:test';
import { authLinkProblem, cfGoogleStartUrl } from '@clube-do-jogo/domain';
import { CfAuthError } from '@clube-do-jogo/data';
import { assertSharedTopics } from '../fixtures/cf-realtime';

const memory = new Map<string, string>();
const keychain = new Map<string, string>();
const appStateListeners: Array<(state: string) => void> = [];
mock.module('react-native', {
  namedExports: {
    AppState: {
      currentState: 'active',
      addEventListener: (_type: string, listener: (state: string) => void) => {
        appStateListeners.push(listener);
        return { remove: () => appStateListeners.splice(appStateListeners.indexOf(listener), 1) };
      },
    },
  },
});
mock.module('expo-crypto', {
  namedExports: {
    CryptoDigestAlgorithm: { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA384: 'SHA-384', SHA512: 'SHA-512' },
    digest: async () => new ArrayBuffer(0),
    getRandomValues: <T>(array: T) => array,
    randomUUID: () => crypto.randomUUID(),
  },
});
mock.module('@react-native-async-storage/async-storage', {
  defaultExport: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => void memory.set(key, value),
    removeItem: async (key: string) => void memory.delete(key),
  },
});
mock.module('expo-secure-store', {
  namedExports: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
    getItemAsync: async (key: string) => keychain.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void keychain.set(key, value),
    deleteItemAsync: async (key: string) => void keychain.delete(key),
  },
});
Object.assign(globalThis, { __DEV__: false });

const ENV = ['EXPO_PUBLIC_CF_API_URL', 'EXPO_PUBLIC_NEON_DATA_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'] as const;
const USER = '11111111-1111-4111-8111-111111111111';

function setEnv(values: Partial<Record<(typeof ENV)[number], string>>) {
  for (const key of ENV) delete process.env[key];
  Object.assign(process.env, values);
}

const platform = (async () => ({
  config: await import('../../apps/mobile/src/platform/config'),
  cf: await import('../../apps/mobile/src/platform/cf'),
  cfBackend: await import('../../apps/mobile/src/platform/cf-backend'),
  supabase: await import('../../apps/mobile/src/platform/supabase'),
  api: await import('../../apps/mobile/src/platform/api'),
}))();
const pkce = import('../../apps/mobile/src/areas/auth/pkce');
const callback = import('../../apps/mobile/src/areas/auth/callback');
const authSource = import('../../apps/mobile/src/boot/auth-source');

function tokens(n: number, refreshToken?: string) {
  return Response.json({ access_token: `access-${n}`, token_type: 'bearer', expires_in: 900, user: { id: USER, email: 'ana@example.com' }, ...(refreshToken ? { refresh_token: refreshToken } : {}) });
}

test('with no Cloudflare variables the app stays on Supabase', async () => {
  const { config, cf, supabase } = await platform;
  setEnv({ EXPO_PUBLIC_SUPABASE_URL: 'https://project.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' });
  cf.resetMobileCfForTests();
  supabase.resetMobileSupabaseClientForTests();
  assert.equal(config.getCloudflareBackend(), null);
  assert.equal(cf.getMobileCf(), null);
  const port = supabase.getMobileDataPort(null);
  assert.ok(port);
  assert.equal(port.database, supabase.getMobileSupabaseClient());
  assert.equal('exchangeCode' in port.auth, false);
});

test('with no backend at all the app has no data port (demo mode)', async () => {
  const { cf, supabase } = await platform;
  setEnv({});
  cf.resetMobileCfForTests();
  supabase.resetMobileSupabaseClientForTests();
  assert.equal(supabase.getMobileDataPort(null), null);
});

test('one Cloudflare variable alone, or a bad URL, keeps Supabase', async () => {
  const { config } = await platform;
  setEnv({ EXPO_PUBLIC_CF_API_URL: 'https://api.clube.test' });
  assert.equal(config.getCloudflareBackend(), null);
  setEnv({ EXPO_PUBLIC_CF_API_URL: 'https://api.clube.test', EXPO_PUBLIC_NEON_DATA_API_URL: 'not a url' });
  assert.equal(config.getCloudflareBackend(), null);
  setEnv({ EXPO_PUBLIC_CF_API_URL: 'http://api.clube.test', EXPO_PUBLIC_NEON_DATA_API_URL: 'https://neon.test/rest/v1' });
  assert.equal(config.getCloudflareBackend(), null);
});

test('a dev build only reaches a Cloudflare stack on this machine or the LAN', async () => {
  const { config } = await platform;
  Object.assign(globalThis, { __DEV__: true });
  try {
    setEnv({ EXPO_PUBLIC_CF_API_URL: 'https://api.clube.test', EXPO_PUBLIC_NEON_DATA_API_URL: 'https://neon.test/rest/v1' });
    assert.equal(config.getCloudflareBackend(), null);
    setEnv({ EXPO_PUBLIC_CF_API_URL: 'http://10.0.2.2:8787', EXPO_PUBLIC_NEON_DATA_API_URL: 'http://192.168.1.20:3001/rest/v1' });
    assert.deepEqual(config.getCloudflareBackend(), { apiUrl: 'http://10.0.2.2:8787', dataApiUrl: 'http://192.168.1.20:3001/rest/v1' });
  } finally {
    Object.assign(globalThis, { __DEV__: false });
  }
});

test('with both variables every data port is a club-scoped CfDataPort sharing one auth', async () => {
  const { cf, supabase } = await platform;
  setEnv({ EXPO_PUBLIC_CF_API_URL: 'https://api.clube.test/', EXPO_PUBLIC_NEON_DATA_API_URL: 'https://neon.test/rest/v1' });
  cf.resetMobileCfForTests();
  const backend = cf.getMobileCf();
  assert.ok(backend);
  assert.deepEqual(backend.backend, { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' });
  const account = supabase.getMobileDataPort(null);
  const club = supabase.getMobileDataPort('club-1');
  assert.equal(account, backend.port(null));
  assert.equal(club, backend.port('club-1'));
  assert.notEqual(account, club);
  assert.equal(account?.auth, backend.auth);
  assert.equal(club?.auth, backend.auth);
});

test('account and club ports share one realtime connection per topic', async () => {
  const { cfBackend } = await platform;
  const storage = { getItem: async () => 'refresh-0', setItem: async () => undefined, removeItem: async () => undefined };
  await assertSharedTopics(USER, () => tokens(1, 'refresh-1'), fetch =>
    cfBackend.createMobileCfBackend({ apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' }, { storage, createCode: () => 'renewal-code-for-tests', fetch }),
  );
});

test('the refresh token lives under its own key in the native store', async () => {
  const { cfBackend } = await platform;
  const store = cfBackend.refreshTokenStore({
    getItem: async (key) => memory.get(key) ?? null,
    setItem: async (key, value) => void memory.set(key, value),
    removeItem: async (key) => void memory.delete(key),
  });
  await store.set('refresh-1');
  assert.equal(memory.get(cfBackend.CF_REFRESH_TOKEN_KEY), 'refresh-1');
  assert.equal(await store.get(), 'refresh-1');
  await store.clear();
  assert.equal(memory.has(cfBackend.CF_REFRESH_TOKEN_KEY), false);
});

test('PKCE matches the RFC 7636 example and every pair is S256 base64url', async () => {
  const { base64Url, createPkcePair } = await pkce;
  const sha256 = async (data: Uint8Array<ArrayBuffer>) => {
    const hash = createHash('sha256').update(data).digest();
    return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength) as ArrayBuffer;
  };
  const rfc = Uint8Array.from([116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121]);
  assert.deepEqual(await createPkcePair({ randomBytes: () => rfc, sha256 }), {
    verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
    challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  });
  for (let round = 0; round < 20; round += 1) {
    const pair = await createPkcePair({ randomBytes: (n) => new Uint8Array(randomBytes(n)), sha256 });
    assert.match(pair.verifier, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(pair.challenge, createHash('sha256').update(pair.verifier).digest('base64url'));
    const url = new URL(cfGoogleStartUrl({ apiUrl: 'https://api.clube.test', platform: 'mobile', redirectUri: 'clubedojogo://auth/callback', codeChallenge: pair.challenge, next: '/inicio' }));
    assert.equal(url.searchParams.get('code_challenge'), pair.challenge);
    assert.equal(url.toString().includes(pair.verifier), false);
  }
  for (const length of [0, 1, 2, 3, 4, 5, 31, 32, 33]) {
    const bytes = new Uint8Array(randomBytes(length));
    assert.equal(base64Url(bytes), Buffer.from(bytes).toString('base64url'), `length ${length}`);
  }
});

test('the exchange code is redeemed once, with the held verifier, which is then gone', async () => {
  const { cf } = await platform;
  const { holdVerifier, redeemGoogleCode } = await pkce;
  setEnv({ EXPO_PUBLIC_CF_API_URL: 'https://api.clube.test', EXPO_PUBLIC_NEON_DATA_API_URL: 'https://neon.test/rest/v1' });
  cf.resetMobileCfForTests();
  memory.clear();
  keychain.clear();
  const calls: Array<{ path: string; body: unknown }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.pathname === '/v1/auth/exchange') return tokens(1, 'refresh-1');
    return Response.json({ error: 'invalid_grant' }, { status: 401 });
  }) as typeof fetch;
  try {
    const backend = cf.getMobileCf();
    assert.ok(backend);
    holdVerifier('verifier-1');
    const exchange = (code: string, verifier: string) => backend.auth.exchangeCode(code, verifier);
    const [first, second] = await Promise.all([redeemGoogleCode('code-1', exchange), redeemGoogleCode('code-1', exchange)]);
    assert.equal(first, null);
    assert.equal(second, null);
    assert.deepEqual(calls.filter((call) => call.path === '/v1/auth/exchange'), [{ path: '/v1/auth/exchange', body: { code: 'code-1', code_verifier: 'verifier-1' } }]);
    assert.equal((await backend.auth.session())?.userId, USER);
    assert.equal(keychain.get('clube-do-jogo_cf-refresh-token'), 'refresh-1');
    assert.equal(memory.has('clube-do-jogo:cf-refresh-token'), false);
    assert.deepEqual(await redeemGoogleCode('code-2', exchange), { code: 'missing_verifier' });
    assert.equal(calls.filter((call) => call.path === '/v1/auth/exchange').length, 1);
    backend.auth.close();
  } finally {
    globalThis.fetch = original;
  }
});

test('a rejected exchange keeps its code for the problem screen', async () => {
  const { holdVerifier, redeemGoogleCode, takeVerifier } = await pkce;
  holdVerifier('verifier-2');
  assert.deepEqual(await redeemGoogleCode('code-3', async () => { throw new CfAuthError(400, 'invalid_grant'); }), { code: 'invalid_grant' });
  holdVerifier('verifier-3');
  assert.deepEqual(await redeemGoogleCode('code-4', async () => { throw new TypeError('Network request failed'); }), { code: 'exchange_failed' });
  assert.equal(takeVerifier(), null);
});

test('Cloudflare callback errors map to clear member-facing problems', async () => {
  const { callbackStep } = await callback;
  for (const [error, title] of [
    ['account_deleted', 'Esta conta foi excluída'],
    ['profile_unavailable', 'Não foi possível abrir sua conta agora'],
    ['identity_conflict', 'Este e-mail já tem outra conta'],
    ['access_denied', 'Login cancelado'],
  ] as const) {
    const step = callbackStep({ error }, null);
    assert.equal(step.kind, 'fail');
    assert.equal(authLinkProblem({ reason: step.kind === 'fail' ? step.reason : null, google: true }).title, title);
  }
  assert.deepEqual(callbackStep({ code: 'xyz', next: '/c/clube' }, null), { kind: 'exchange', code: 'xyz', target: '/c/clube', type: null });
});

test('the API transport sends the Cloudflare bearer and refreshes once on 401', async () => {
  const { api } = await platform;
  const asked: unknown[] = [];
  const queue = ['access-1', 'access-2'];
  const source = { getAccessToken: async (options?: unknown) => { asked.push(options); return queue.shift() ?? null; } };
  const sent: string[] = [];
  const statuses = [401, 200];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(new Headers(init.headers).get('Authorization') ?? '');
    assert.equal(init.credentials, 'omit');
    return new Response('{}', { status: statuses.shift() ?? 200 });
  }) as typeof fetch;
  try {
    const response = await api.createMobileApiTransport(source, 'https://clube.example.com').request('/api/discover', { headers: { Authorization: 'Bearer forged' } });
    assert.equal(response.status, 200);
    assert.deepEqual(sent, ['Bearer access-1', 'Bearer access-2']);
    assert.deepEqual(asked, [undefined, { forceRefresh: true, rejectedToken: 'access-1' }]);
  } finally {
    globalThis.fetch = original;
  }
});

test('the API transport says the session expired when Cloudflare has none', async () => {
  const { api } = await platform;
  await assert.rejects(
    api.createMobileApiTransport({ getAccessToken: async () => null }, 'https://clube.example.com').request('/api/discover'),
    { message: 'Sua sessão expirou. Entre novamente para continuar.' },
  );
});

test('the Cloudflare auth source refreshes on foreground, never asks for MFA, signs out locally', async () => {
  const { cloudflareAuthSource } = await authSource;
  const events: string[] = [];
  const session = { userId: USER, accessToken: 'access-1', expiresAt: null, email: 'ana@example.com' };
  const source = cloudflareAuthSource(
    {
      onChange: (listener) => {
        listener('INITIAL_SESSION', session);
        return () => events.push('unsubscribed');
      },
      session: async () => session,
      retry: async () => session,
      getAccessToken: async () => {
        events.push('token');
        return 'access-1';
      },
      signOut: async (scope) => void events.push(`signOut:${scope}`),
    },
    { addEventListener: (_type, listener) => {
      appStateListeners.push(listener);
      return { remove: () => void appStateListeners.splice(appStateListeners.indexOf(listener), 1) };
    } },
  );
  const seen: Array<{ userId: string; email: string | null } | null> = [];
  const stop = source.onChange((next) => seen.push(next && { userId: next.userId, email: next.email }));
  assert.deepEqual(seen, [{ userId: USER, email: 'ana@example.com' }]);
  const read = await source.read();
  assert.equal(read.error, null);
  assert.equal(await read.session?.mfaPending(), false);
  const unbind = source.bindAppState();
  for (const listener of [...appStateListeners]) listener('background');
  assert.deepEqual(events, []);
  for (const listener of [...appStateListeners]) listener('active');
  assert.deepEqual(events, ['token']);
  unbind();
  assert.equal(appStateListeners.length, 0);
  assert.equal(await source.storedUser(), null);
  await source.signOut();
  stop();
  assert.deepEqual(events, ['token', 'signOut:local', 'unsubscribed']);
});

test('the Cloudflare auth source reports a failed read instead of throwing', async () => {
  const { cloudflareAuthSource } = await authSource;
  const failure = new Error('offline');
  const source = cloudflareAuthSource(
    { onChange: () => () => undefined, session: async () => { throw failure; }, retry: async () => { throw failure; }, getAccessToken: async () => null, signOut: async () => undefined },
    { addEventListener: () => ({ remove: () => undefined }) },
  );
  assert.deepEqual(await source.read(), { session: null, error: failure });
});

test('the Supabase auth source keeps the MFA check and the Supabase calls', async () => {
  const { supabaseAuthSource } = await authSource;
  const calls: string[] = [];
  const session = { access_token: 'jwt', user: { id: USER, email: 'ana@example.com', factors: [] } };
  const client = {
    auth: {
      onAuthStateChange: (listener: (event: string, next: unknown) => void) => {
        listener('INITIAL_SESSION', session);
        return { data: { subscription: { unsubscribe: () => void calls.push('unsubscribe') } } };
      },
      getSession: async () => ({ data: { session }, error: null }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null }) },
    },
  };
  const source = supabaseAuthSource(client as never, {
    bindAppState: () => {
      calls.push('bind');
      return () => void calls.push('unbind');
    },
    storedUser: async () => ({ userId: USER, assured: true }),
    signOut: async () => void calls.push('signOut'),
  });
  const seen: string[] = [];
  const stop = source.onChange((next) => seen.push(next?.userId ?? 'none'));
  const read = await source.read();
  assert.equal(read.session?.userId, USER);
  assert.equal(read.session?.email, 'ana@example.com');
  assert.equal(await read.session?.mfaPending(), true);
  source.bindAppState()();
  await source.signOut();
  stop();
  assert.deepEqual(seen, [USER]);
  assert.deepEqual(await source.storedUser(), { userId: USER, assured: true });
  assert.deepEqual(calls, ['bind', 'unbind', 'signOut', 'unsubscribe']);
  const failing = supabaseAuthSource({ auth: { getSession: async () => ({ data: { session: null }, error: { message: 'boom' } }) } } as never, {
    bindAppState: () => () => undefined,
    storedUser: async () => null,
    signOut: async () => undefined,
  });
  assert.deepEqual(await failing.read(), { session: null, error: { message: 'boom' } });
});

test('in Cloudflare mode a phone registers for push in the Worker', async (t) => {
  const { cf, supabase } = await platform;
  const { getMobilePushApi } = await import('../../apps/mobile/src/platform/api-transport');
  const calls: Array<{ url: string; method?: string; authorization: string | null; body: unknown }> = [];
  const reach = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = reach;
    setEnv({});
    cf.resetMobileCfForTests();
    supabase.resetMobileSupabaseClientForTests();
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/auth/refresh')) return tokens(1, 'refresh-2');
    calls.push({ url, method: init?.method, authorization: new Headers(init?.headers).get('authorization'), body: JSON.parse(String(init?.body)) });
    return Response.json(init?.method === 'DELETE' ? { unlinked: true } : { rotated: true, transferred: false });
  }) as typeof fetch;

  setEnv({ EXPO_PUBLIC_CF_API_URL: 'https://api.test', EXPO_PUBLIC_NEON_DATA_API_URL: 'https://neon.test/rest/v1' });
  cf.resetMobileCfForTests();
  keychain.set('clube-do-jogo_cf-refresh-token', 'refresh-1');
  const installation = { installationId: 'installation-1', expoPushToken: 'ExponentPushToken[abcdefghijkl]' };
  const push = getMobilePushApi();
  assert.deepEqual(await push.register({ ...installation, projectId: 'project', platform: 'ios' }), { rotated: true, transferred: false });
  assert.deepEqual(await push.unlink(installation), { unlinked: true });
  const url = 'https://api.test/v1/push/native-installations';
  assert.deepEqual(calls, [
    { url, method: 'POST', authorization: 'Bearer access-1', body: { ...installation, projectId: 'project', platform: 'ios' } },
    { url, method: 'DELETE', authorization: 'Bearer access-1', body: installation },
  ]);
  cf.getMobileCf()?.auth.close();
});

import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

const legacy = new Map<string, string>();
const keychain = new Map<string, { value: string; options: unknown }>();
const legacyReads: string[] = [];
let keychainWritesFail = false;
let keychainDropsWrites = false;
let keychainReadsFail = false;
let killBefore: string | null = null;

function step(name: string) {
  if (killBefore === name) throw new Error(`killed before ${name}`);
}

mock.module('react-native', {
  namedExports: { AppState: { currentState: 'background', addEventListener: () => ({ remove: () => undefined }) } },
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
    getItem: async (key: string) => {
      legacyReads.push(key);
      return legacy.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
      step(`write ${key}`);
      legacy.set(key, value);
    },
    removeItem: async (key: string) => {
      step(`remove ${key}`);
      legacy.delete(key);
    },
  },
});
mock.module('expo-secure-store', {
  namedExports: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
    getItemAsync: async (key: string) => {
      assert.match(key, /^[A-Za-z0-9._-]+$/);
      if (keychainReadsFail) throw new Error('keychain locked');
      return keychain.get(key)?.value ?? null;
    },
    setItemAsync: async (key: string, value: string, options: unknown) => {
      assert.match(key, /^[A-Za-z0-9._-]+$/);
      if (keychainWritesFail) throw new Error('keystore unavailable');
      if (!keychainDropsWrites) keychain.set(key, { value, options });
    },
    deleteItemAsync: async (key: string) => void keychain.delete(key),
  },
});
Object.assign(globalThis, { __DEV__: false });

const USER = '11111111-1111-4111-8111-111111111111';
const CF_KEY = 'clube-do-jogo:cf-refresh-token';
const CF_KEYCHAIN_KEY = 'clube-do-jogo_cf-refresh-token';

const modules = (async () => ({
  storage: await import('../../apps/mobile/src/platform/storage'),
  cfBackend: await import('../../apps/mobile/src/platform/cf-backend'),
  cf: await import('../../apps/mobile/src/platform/cf'),
  supabase: await import('../../apps/mobile/src/platform/supabase'),
  mobileAuth: await import('../../apps/mobile/src/boot/mobile-auth'),
}))();

function reset() {
  legacy.clear();
  keychain.clear();
  legacyReads.length = 0;
  keychainWritesFail = false;
  keychainDropsWrites = false;
  keychainReadsFail = false;
  killBefore = null;
}

function tokens(n: number, refreshToken: string) {
  return Response.json({ access_token: `access-${n}`, token_type: 'bearer', expires_in: 900, user: { id: USER, email: 'ana@example.com' }, refresh_token: refreshToken });
}

test('a member signed in on the old version keeps the session, now in the keychain, and the plain copy is gone', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  assert.deepEqual(keychain.get(CF_KEYCHAIN_KEY), { value: 'refresh-old', options: { keychainAccessible: 'after-first-unlock-this-device-only' } });
  assert.equal(legacy.has(CF_KEY), false);
  legacyReads.length = 0;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  assert.equal(legacyReads.includes(CF_KEY), false);
});

test('when the keychain refuses the migration the member stays signed in and the old copy waits for the next open', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  keychainWritesFail = true;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  assert.equal(legacy.get(CF_KEY), 'refresh-old');
  keychainWritesFail = false;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-old');
  assert.equal(legacy.has(CF_KEY), false);
});

test('the plain copy stays when the keychain reports success without keeping the token', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  keychainDropsWrites = true;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  assert.equal(legacy.get(CF_KEY), 'refresh-old');
});

test('a member whose keychain never works keeps the renewed token across restarts', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  keychainWritesFail = true;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-renewed');
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-renewed');
});

test('after a half-finished migration a keychain write failure keeps the newest token, not the old one', async () => {
  const { storage } = await modules;
  reset();
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-old');
  legacy.set(CF_KEY, 'refresh-old');
  keychainWritesFail = true;
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-renewed');
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-renewed');
  keychainWritesFail = false;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-renewed');
  assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-renewed');
  assert.equal(legacy.has(CF_KEY), false);
});

test('an app killed anywhere in the migration still opens signed in, and the plain copy goes on the next open', async () => {
  const { storage } = await modules;
  for (const point of [`write ${CF_KEY}:in-keychain`, `remove ${CF_KEY}`]) {
    reset();
    legacy.set(CF_KEY, 'refresh-old');
    killBefore = point;
    await storage.secureSessionStorage.getItem(CF_KEY);
    assert.equal(legacy.get(CF_KEY), 'refresh-old', point);
    killBefore = null;
    assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old', point);
    assert.equal(legacy.has(CF_KEY), false, point);
  }
});

test('an app killed while falling back never leaves the newest token hidden behind the old keychain one', async () => {
  const { storage } = await modules;
  reset();
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-old');
  legacy.set(CF_KEY, 'refresh-old');
  keychainWritesFail = true;
  killBefore = `remove ${CF_KEY}:in-keychain`;
  await assert.rejects(storage.secureSessionStorage.setItem(CF_KEY, 'refresh-renewed'));
  assert.equal(legacy.get(CF_KEY), 'refresh-old');
});

test('a member from the old version stays signed in while the keychain cannot be read', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  keychainReadsFail = true;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-old');
  assert.equal(legacy.get(CF_KEY), 'refresh-old');
});

test('a failed keychain read of a migrated session is an error, not a sign-out', async () => {
  const { storage } = await modules;
  reset();
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-1');
  keychainReadsFail = true;
  await assert.rejects(storage.secureSessionStorage.getItem(CF_KEY), /keychain locked/);
  keychainReadsFail = false;
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), 'refresh-1');
});

test('reinstalling the app does not bring back the session iOS keeps in the keychain', async () => {
  const { storage } = await modules;
  reset();
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-1');
  legacy.clear();
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), null);
  assert.equal(keychain.has(CF_KEYCHAIN_KEY), false);
});

test('a new sign-in never falls back to the plain store', async () => {
  const { storage } = await modules;
  reset();
  keychainWritesFail = true;
  await assert.rejects(storage.secureSessionStorage.setItem(CF_KEY, 'refresh-new'), /keystore unavailable/);
  assert.equal(legacy.has(CF_KEY), false);
});

test('signing in writes only to the keychain and drops any stale plain copy', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-stale');
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-new');
  assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-new');
  assert.equal(legacy.has(CF_KEY), false);
});

test('signing out clears both the keychain and the plain store', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-stale');
  await storage.secureSessionStorage.setItem(CF_KEY, 'refresh-1');
  legacy.set(CF_KEY, 'refresh-stale');
  await storage.secureSessionStorage.removeItem(CF_KEY);
  assert.equal(keychain.has(CF_KEYCHAIN_KEY), false);
  assert.equal(legacy.has(CF_KEY), false);
  assert.equal(await storage.secureSessionStorage.getItem(CF_KEY), null);
});

test('a token written while the migration runs is not overwritten by the old one', async () => {
  const { storage } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  const read = storage.secureSessionStorage.getItem(CF_KEY);
  const write = storage.secureSessionStorage.setItem(CF_KEY, 'refresh-rotated');
  assert.equal(await read, 'refresh-old');
  await write;
  assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-rotated');
  assert.equal(legacy.has(CF_KEY), false);
});

test('Cloudflare: the migrated refresh token renews the session, the rotated one lands in the keychain, sign-out clears it', async () => {
  const { cf } = await modules;
  reset();
  legacy.set(CF_KEY, 'refresh-old');
  const sent: Array<Record<string, string>> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path === '/v1/auth/refresh') {
      sent.push(JSON.parse(String(init?.body)));
      assert.ok([...keychain.values()].some(({ value }) => value === sent.at(-1)?.renewal_code), 'the code is saved before the request');
      return tokens(sent.length, `refresh-${sent.length + 1}`);
    }
    return Response.json({});
  }) as typeof fetch;
  process.env.EXPO_PUBLIC_CF_API_URL = 'https://api.clube.test';
  process.env.EXPO_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';
  cf.resetMobileCfForTests();
  try {
    const backend = cf.getMobileCf();
    assert.ok(backend);
    assert.equal((await backend.auth.session())?.userId, USER);
    const { renewal_code: firstCode } = sent[0];
    assert.match(firstCode, /^[\w-]{36}$/);
    assert.deepEqual(sent, [{ refresh_token: 'refresh-old', renewal_code: firstCode }]);
    assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-2');
    assert.equal(legacy.has(CF_KEY), false);
    assert.equal(await backend.auth.getAccessToken({ forceRefresh: true, rejectedToken: 'access-1' }), 'access-2');
    const { renewal_code: secondCode } = sent[1];
    assert.notEqual(secondCode, firstCode);
    assert.deepEqual(sent[1], { refresh_token: 'refresh-2', renewal_code: secondCode });
    assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-3');
    await backend.auth.signOut('local');
    assert.equal(keychain.has(CF_KEYCHAIN_KEY), false);
    assert.equal(legacy.has(CF_KEY), false);
    backend.auth.close();
  } finally {
    globalThis.fetch = original;
    delete process.env.EXPO_PUBLIC_CF_API_URL;
    delete process.env.EXPO_PUBLIC_NEON_DATA_API_URL;
    cf.resetMobileCfForTests();
  }
});

const SB_KEY = 'sb-project-auth-token';

function supabaseSession(refreshToken: string, lifetime = 3600) {
  const expiresAt = Math.floor(Date.now() / 1000) + lifetime;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: USER, aal: 'aal1', exp: expiresAt })}.signature`;
  return { access_token: accessToken, refresh_token: refreshToken, token_type: 'bearer', expires_in: lifetime, expires_at: expiresAt, user: { id: USER, aud: 'authenticated', email: 'ana@example.com', factors: [] } };
}

const keptRefreshToken = () => JSON.parse(keychain.get(SB_KEY)?.value ?? 'null')?.refresh_token;

async function withSupabase(run: (calls: string[]) => Promise<void>, cloudflare = false) {
  const { cf, supabase, mobileAuth } = await modules;
  const resetClients = () => {
    cf.resetMobileCfForTests();
    supabase.resetMobileSupabaseClientForTests();
    mobileAuth.resetMobileAuthSourceForTests();
  };
  reset();
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type');
      calls.push(grant === 'refresh_token' ? `refresh:${JSON.parse(String(init?.body)).refresh_token}` : String(grant));
      return Response.json(supabaseSession(grant === 'refresh_token' ? 'sb-renewed' : 'sb-signed-in'));
    }
    calls.push(url.pathname);
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  if (cloudflare) {
    process.env.EXPO_PUBLIC_CF_API_URL = 'https://api.clube.test';
    process.env.EXPO_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';
  }
  resetClients();
  try {
    await run(calls);
  } finally {
    if (!cloudflare) await supabase.getMobileSupabaseClient()?.auth.stopAutoRefresh();
    cf.getMobileCf()?.auth.close();
    globalThis.fetch = original;
    for (const key of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_CF_API_URL', 'EXPO_PUBLIC_NEON_DATA_API_URL']) delete process.env[key];
    resetClients();
  }
}

test('Supabase: a session saved by the old version is restored without a new login and moved to the keychain', () =>
  withSupabase(async (calls) => {
    const { supabase, mobileAuth } = await modules;
    legacy.set(SB_KEY, JSON.stringify(supabaseSession('sb-old')));
    assert.deepEqual(await mobileAuth.getMobileAuthSource()?.storedUser(), { userId: USER, assured: true });
    const { data } = await supabase.getMobileSupabaseClient()!.auth.getSession();
    assert.equal(data.session?.refresh_token, 'sb-old');
    assert.deepEqual(calls, []);
    assert.equal(keptRefreshToken(), 'sb-old');
    assert.equal(legacy.has(SB_KEY), false);
    assert.deepEqual(await mobileAuth.getMobileAuthSource()?.storedUser(), { userId: USER, assured: true });
  }));

test('Supabase: an expired session from the old version is renewed and the new token lands only in the keychain', () =>
  withSupabase(async (calls) => {
    const { supabase } = await modules;
    legacy.set(SB_KEY, JSON.stringify(supabaseSession('sb-old', -60)));
    const { data } = await supabase.getMobileSupabaseClient()!.auth.getSession();
    assert.equal(data.session?.refresh_token, 'sb-renewed');
    assert.deepEqual(calls, ['refresh:sb-old']);
    assert.equal(keptRefreshToken(), 'sb-renewed');
    assert.equal(legacy.has(SB_KEY), false);
  }));

test('Supabase: signing in keeps the tokens out of the plain store and signing out removes them', () =>
  withSupabase(async () => {
    const { supabase, mobileAuth } = await modules;
    const { error } = await supabase.getMobileSupabaseClient()!.auth.signInWithPassword({ email: 'ana@example.com', password: 'test-password' });
    assert.equal(error, null);
    assert.equal(keptRefreshToken(), 'sb-signed-in');
    assert.equal([...legacy.values()].some((value) => value.includes('sb-signed-in')), false);
    await mobileAuth.getMobileAuthSource()?.signOut();
    assert.equal(keychain.has(SB_KEY), false);
    assert.deepEqual([...legacy.keys()], []);
  }));

test('a Cloudflare build also moves the Supabase session an old version left in the plain store', () =>
  withSupabase(async () => {
    const { mobileAuth } = await modules;
    legacy.set(SB_KEY, JSON.stringify(supabaseSession('sb-old')));
    mobileAuth.getMobileAuthSource();
    for (let turn = 0; turn < 50 && legacy.has(SB_KEY); turn += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(keptRefreshToken(), 'sb-old');
    assert.equal(legacy.has(SB_KEY), false);
    await mobileAuth.getMobileAuthSource()?.signOut();
    assert.equal(keychain.has(SB_KEY), false);
  }, true));

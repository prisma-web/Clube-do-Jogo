import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

const legacy = new Map<string, string>();
const keychain = new Map<string, { value: string; options: unknown }>();
const legacyReads: string[] = [];
let keychainWritesFail = false;
let keychainDropsWrites = false;

mock.module('react-native', {
  namedExports: { AppState: { currentState: 'background', addEventListener: () => ({ remove: () => undefined }) } },
});
mock.module('expo-crypto', {
  namedExports: {
    CryptoDigestAlgorithm: { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA384: 'SHA-384', SHA512: 'SHA-512' },
    digest: async () => new ArrayBuffer(0),
    getRandomValues: <T>(array: T) => array,
  },
});
mock.module('@react-native-async-storage/async-storage', {
  defaultExport: {
    getItem: async (key: string) => {
      legacyReads.push(key);
      return legacy.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => void legacy.set(key, value),
    removeItem: async (key: string) => void legacy.delete(key),
  },
});
mock.module('expo-secure-store', {
  namedExports: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
    getItemAsync: async (key: string) => {
      assert.match(key, /^[A-Za-z0-9._-]+$/);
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
}))();

function reset() {
  legacy.clear();
  keychain.clear();
  legacyReads.length = 0;
  keychainWritesFail = false;
  keychainDropsWrites = false;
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
  assert.deepEqual(legacyReads, []);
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
  const sent: unknown[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path === '/v1/auth/refresh') {
      sent.push(JSON.parse(String(init?.body)));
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
    assert.deepEqual(sent, [{ refresh_token: 'refresh-old' }]);
    assert.equal(keychain.get(CF_KEYCHAIN_KEY)?.value, 'refresh-2');
    assert.equal(legacy.has(CF_KEY), false);
    assert.equal(await backend.auth.getAccessToken({ forceRefresh: true, rejectedToken: 'access-1' }), 'access-2');
    assert.deepEqual(sent, [{ refresh_token: 'refresh-old' }, { refresh_token: 'refresh-2' }]);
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

test('Supabase: a session saved by the old version is restored from the plain store and moved to the keychain', async () => {
  const { supabase } = await modules;
  reset();
  const key = 'sb-project-auth-token';
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: USER, aal: 'aal1', exp: expiresAt })}.signature`;
  const session = { access_token: accessToken, refresh_token: 'sb-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, user: { id: USER, aud: 'authenticated', email: 'ana@example.com' } };
  legacy.set(key, JSON.stringify(session));
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  supabase.resetMobileSupabaseClientForTests();
  const client = supabase.getMobileSupabaseClient();
  try {
    assert.ok(client);
    await client.auth.stopAutoRefresh();
    const { data } = await client.auth.getSession();
    assert.equal(data.session?.user.id, USER);
    assert.equal(data.session?.refresh_token, 'sb-refresh');
    assert.equal(JSON.parse(keychain.get(key)?.value ?? 'null')?.refresh_token, 'sb-refresh');
    assert.equal(legacy.has(key), false);
  } finally {
    await client?.auth.stopAutoRefresh();
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    supabase.resetMobileSupabaseClientForTests();
  }
});

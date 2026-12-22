import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';

mock.module('expo-secure-store', { namedExports: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0 } });

const publicEnvironment = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  'EXPO_PUBLIC_API_BASE_URL',
  'EXPO_PUBLIC_API_URL',
  'EXPO_PUBLIC_RANKING_FORMULA',
] as const;
const savedEnvironment = new Map(publicEnvironment.map(key => [key, process.env[key]]));

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://supabase.example.test/';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'publishable-test-key';
process.env.EXPO_PUBLIC_API_BASE_URL = 'https://api.example.test';
delete process.env.EXPO_PUBLIC_API_URL;
delete process.env.EXPO_PUBLIC_RANKING_FORMULA;

const modulesPromise = (async () => {
  try {
    const [apiModule, configModule, storageModule] = await Promise.all([
      import('../../apps/mobile/src/platform/api'),
      import('../../apps/mobile/src/platform/config'),
      import('../../apps/mobile/src/platform/storage'),
    ]);
    return { apiModule, configModule, storageModule };
  } finally {
    for (const key of publicEnvironment) {
      const value = savedEnvironment.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
})();

function sessionClient(session: { access_token: string } | null, error: Error | null = null): SupabaseClient {
  return {
    auth: {
      getSession: async () => ({ data: { session }, error }),
    },
  } as unknown as SupabaseClient;
}

test('storage preserva payload acima de 8KB e propaga falha de espaço', async () => {
  const { storageModule } = await modulesPromise;
  const values = new Map<string, string>();
  const storage = storageModule.createNativeStorage({
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
    removeItem: async key => {
      values.delete(key);
    },
  });
  const payload = 'session-'.repeat(1025);

  await storage.setItem('supabase-session', payload);
  assert.equal(payload.length > 8192, true);
  assert.equal(await storage.getItem('supabase-session'), payload);
  await storage.removeItem('supabase-session');
  assert.equal(await storage.getItem('supabase-session'), null);

  const quotaError = new Error('storage quota exceeded');
  const failingStorage = storageModule.createNativeStorage({
    getItem: async () => null,
    setItem: async () => {
      throw quotaError;
    },
    removeItem: async () => undefined,
  });
  await assert.rejects(failingStorage.setItem('supabase-session', payload), quotaError);
});

test('build de release aceita URL Supabase e expõe callback/API sem credencial privada', () => {
  return modulesPromise.then(({ configModule }) => {
    Object.assign(globalThis, { __DEV__: false });
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://supabase.example.test/';
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'publishable-test-key';
    try {
      assert.deepEqual(configModule.getSupabaseConfig(), {
        url: 'https://supabase.example.test',
        publishableKey: 'publishable-test-key',
      });
    } finally {
      for (const key of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] as const) {
        const value = savedEnvironment.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    assert.equal(configModule.getApiBaseUrl(), 'https://api.example.test');
    assert.equal(configModule.getRankingFormula(), 'preference');
    assert.equal(configModule.AUTH_CALLBACK_URL, 'clubedojogo://auth/callback');
  });
});

test('API usa origem permitida, Bearer da sessão e não envia cookie', async () => {
  const { apiModule } = await modulesPromise;
  const client = sessionClient({ access_token: 'session-access-token' });
  const transport = apiModule.createMobileApiTransport(client, 'https://api.example.test/');
  const originalFetch = globalThis.fetch;
  let seenInput: Parameters<typeof fetch>[0] | undefined;
  let seenInit: Parameters<typeof fetch>[1] | undefined;
  globalThis.fetch = async (input, init) => {
    seenInput = input;
    seenInit = init;
    return new Response(null, { status: 204 });
  };

  try {
    await transport.request('/api/discover?source=friends', {
      headers: { Authorization: 'Bearer forged-token', Cookie: 'web-session=should-not-leak' },
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(String(seenInput), 'https://api.example.test/api/discover?source=friends');
  const headers = new Headers(seenInit?.headers);
  assert.equal(headers.get('Authorization'), 'Bearer session-access-token');
  assert.equal(headers.get('Cookie'), null);
  assert.equal(seenInit?.credentials, 'omit');
  assert.equal(seenInit?.redirect, 'error');
});

test('API rejeita origem e rota fora do servidor configurado', async () => {
  const { apiModule } = await modulesPromise;
  const client = sessionClient({ access_token: 'session-access-token' });
  const transport = apiModule.createMobileApiTransport(client, 'https://api.example.test');

  await assert.rejects(transport.request('https://evil.example.test/api/discover'), /só acessa rotas \/api/);
  await assert.rejects(transport.request('/private/profile'), /só acessa rotas \/api/);
  await assert.rejects(
    apiModule.createMobileApiTransport(client, 'https://api.example.test/v1').request('/api/discover'),
    /URL da API deve ser uma origem HTTPS/,
  );
  await assert.rejects(
    apiModule.createMobileApiTransport(client, 'http://evil.example.test').request('/api/discover'),
    /URL da API deve ser uma origem HTTPS/,
  );
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  try {
    await assert.doesNotReject(
      apiModule.createMobileApiTransport(client, 'http://127.0.0.1:55421').request('/api/health'),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('API não usa sessão inválida nem sessão ausente', async () => {
  const { apiModule } = await modulesPromise;
  const sessionError = new Error('session lookup failed');
  await assert.rejects(
    apiModule.createMobileApiTransport(sessionClient(null, sessionError), 'https://api.example.test').request('/api/discover'),
    /validar sua sessão/,
  );
  await assert.rejects(
    apiModule.createMobileApiTransport(sessionClient(null), 'https://api.example.test').request('/api/discover'),
    /sessão expirou/,
  );
});

function configuredLocalNextUrl(): string | undefined {
  const value = process.env.LOCAL_NEXT_API_URL;
  if (!value) return undefined;
  const parsed = new URL(value);
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || parsed.port !== '3101' || parsed.username || parsed.password) {
    throw new Error('LOCAL_NEXT_API_URL deve apontar somente para http://127.0.0.1:3101');
  }
  return parsed.origin;
}

const localNextUrl = configuredLocalNextUrl();
const localNextCookie = process.env.LOCAL_NEXT_API_COOKIE;

test('Next rejeita Bearer inválido sem herdar cookie de sessão', {
  skip: localNextUrl && localNextCookie
    ? false
    : 'SKIP: defina LOCAL_NEXT_API_URL e LOCAL_NEXT_API_COOKIE para testar o servidor local',
  concurrency: false,
}, async () => {
  const authenticated = await fetch(`${localNextUrl}/api/discover?source=friends&limit=1`, {
    headers: { Cookie: localNextCookie as string },
  });
  assert.equal(authenticated.status, 200, 'A fixture precisa comprovar uma sessão web válida');
  const response = await fetch(`${localNextUrl}/api/discover?source=friends&limit=1`, {
    headers: {
      Authorization: 'Bearer invalid-auth-validation-token',
      Cookie: localNextCookie as string,
    },
  });
  assert.equal(response.status, 401);
});

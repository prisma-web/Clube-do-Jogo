import assert from 'node:assert/strict';
import { createHash, randomFillSync } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { installWebCrypto, type NativeCrypto } from '../../apps/mobile-next/src/platform/web-crypto';

const nodeCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

const expoLike: NativeCrypto = {
  digest: async (algorithm, data) => {
    const hash = createHash(algorithm.replace('-', '').toLowerCase()).update(data).digest();
    return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength);
  },
  getRandomValues: (array) => randomFillSync(array),
};

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

async function oauthStart() {
  const storage = memoryStorage();
  const client = createClient('https://project.supabase.test', 'publishable-key', {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce' },
  });
  const { data, error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'clubedojogo-next://auth/callback', skipBrowserRedirect: true } });
  assert.equal(error, null);
  const url = new URL(data.url ?? '');
  const verifiers = [...storage.values.entries()].filter(([key]) => key.includes('code-verifier')).map(([, value]) => JSON.parse(value) as unknown);
  return { method: url.searchParams.get('code_challenge_method'), challenge: url.searchParams.get('code_challenge'), verifiers };
}

before(() => {
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
});

after(() => {
  if (nodeCrypto) Object.defineProperty(globalThis, 'crypto', nodeCrypto);
});

test('without WebCrypto, as on Hermes, supabase-js falls back to plain PKCE', async () => {
  const { method } = await oauthStart();
  assert.equal(method, 'plain');
});

test('the app crypto shim makes supabase-js send an S256 challenge of its stored verifier', async () => {
  installWebCrypto(expoLike);
  assert.equal(typeof globalThis.crypto?.subtle?.digest, 'function');
  const { method, challenge, verifiers } = await oauthStart();
  assert.equal(method, 's256');
  const verifier = verifiers.find((value): value is string => typeof value === 'string');
  assert.ok(verifier, 'stored verifier');
  assert.match(verifier, /^[0-9a-f]{112}$/);
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));
});

test('the shim keeps an existing getRandomValues and refuses non-integer arrays', () => {
  const own = { getRandomValues: <T extends ArrayBufferView | null>(array: T) => array };
  const host: { crypto?: Partial<Crypto> } = { crypto: own };
  installWebCrypto(expoLike, host);
  assert.equal(host.crypto?.getRandomValues, own.getRandomValues);
  const fresh: { crypto?: Partial<Crypto> } = {};
  installWebCrypto(expoLike, fresh);
  assert.throws(() => fresh.crypto?.getRandomValues?.(new Float32Array(2)), TypeError);
  assert.equal(fresh.crypto?.getRandomValues?.(new Uint8Array(4))?.length, 4);
});

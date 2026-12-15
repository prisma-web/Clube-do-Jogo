import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mock, test } from 'node:test';
import type { MobileCfBackend } from '../../apps/mobile/src/platform/cf-backend';

type BrowserResult = { type: string; url?: string };
type Attempt = { challenge: string; finish: (result: BrowserResult) => void; crash: (error: Error) => void };

const CALLBACK = 'clubedojogo-next://auth/callback';
const attempts: Attempt[] = [];
const visited: string[] = [];

mock.module('expo-crypto', {
  namedExports: {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digest: async (_algorithm: string, data: Uint8Array) => new Uint8Array(createHash('sha256').update(data).digest()).buffer,
    getRandomBytes: (length: number) => new Uint8Array(randomBytes(length)),
  },
});
mock.module('expo-web-browser', {
  namedExports: {
    WebBrowserResultType: { CANCEL: 'cancel' },
    maybeCompleteAuthSession: () => undefined,
    openAuthSessionAsync: (url: string) =>
      new Promise<BrowserResult>((finish, crash) => {
        attempts.push({ challenge: new URL(url).searchParams.get('code_challenge') ?? '', finish, crash });
      }),
  },
});
mock.module('expo-linking', { namedExports: { createURL: () => CALLBACK } });
mock.module('../../apps/mobile/src/platform/index.ts', {
  namedExports: { getMobileSupabaseClient: () => null, getSupabaseConfig: () => null, getMobileSiteUrl: () => null },
});
mock.module('../../apps/mobile/src/lib/nav.ts', { namedExports: { go: (path: string) => void visited.push(path) } });

const oauth = import('../../apps/mobile/src/areas/auth/oauth');
const pkce = import('../../apps/mobile/src/areas/auth/pkce');
const cf = { backend: { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' } } as MobileCfBackend;

async function signIn() {
  const { startGoogleSignIn } = await oauth;
  const opened = attempts.length;
  const done = startGoogleSignIn(cf, '/inicio');
  while (attempts.length === opened) await new Promise((resolve) => setImmediate(resolve));
  return { ...attempts[opened], done };
}

const challengeOf = (verifier: string | null) => (verifier ? createHash('sha256').update(verifier).digest('base64url') : null);

test('a callback with a code keeps the verifier of that attempt for the exchange', async () => {
  const { takeVerifier } = await pkce;
  const attempt = await signIn();
  attempt.finish({ type: 'success', url: `${CALLBACK}?code=abc&next=%2Finicio` });
  await attempt.done;
  assert.equal(visited.at(-1), '/auth/callback?code=abc&next=%2Finicio');
  assert.equal(challengeOf(takeVerifier()), attempt.challenge);
});

test('a callback that brings no code shows the problem and drops the verifier', async () => {
  const { takeVerifier } = await pkce;
  for (const query of ['?error=access_denied', '?error=invalid_state', '?code=&error=google_failed', '']) {
    const attempt = await signIn();
    attempt.finish({ type: 'success', url: `${CALLBACK}${query}` });
    await attempt.done;
    assert.equal(visited.at(-1), `/auth/callback${query}`);
    assert.equal(takeVerifier(), null, query);
  }
});

test('closing the browser, or failing to open it, drops the verifier', async () => {
  const { takeVerifier } = await pkce;
  const closed = await signIn();
  closed.finish({ type: 'cancel' });
  await closed.done;
  assert.equal(takeVerifier(), null);
  const broken = await signIn();
  broken.crash(new Error('no browser'));
  await assert.rejects(broken.done, /no browser/);
  assert.equal(takeVerifier(), null);
});

test('an older attempt that ends without a code leaves the verifier of the newer one', async () => {
  const { redeemGoogleCode } = await pkce;
  for (const [index, ending] of [{ type: 'success', url: `${CALLBACK}?error=access_denied` }, { type: 'dismiss' }].entries()) {
    const older = await signIn();
    const newer = await signIn();
    older.finish(ending);
    await older.done;
    newer.finish({ type: 'success', url: `${CALLBACK}?code=newer-${index}` });
    await newer.done;
    let sent: string | null = null;
    assert.equal(await redeemGoogleCode(`newer-${index}`, async (_code, verifier) => void (sent = verifier)), null);
    assert.equal(challengeOf(sent), newer.challenge);
  }
});

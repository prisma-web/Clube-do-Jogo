import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CfAccountDeletionError, deleteCfAccount } from './cf-account';

const USER = '11111111-1111-4111-8111-111111111111';

function harness(replies: Response[], tokens: Array<string | null> = ['access-1', 'access-2']) {
  const calls: Array<{ url: string; authorization: string | null; credentials?: RequestCredentials; method?: string }> = [];
  const asked: Array<{ forceRefresh?: boolean; rejectedToken?: string } | undefined> = [];
  const auth = {
    async getAccessToken(options?: { forceRefresh?: boolean; rejectedToken?: string }) {
      asked.push(options);
      return tokens.shift() ?? null;
    },
  };
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), authorization: new Headers(init?.headers).get('authorization'), credentials: init?.credentials, method: init?.method });
    return replies.shift() ?? Response.json({}, { status: 500 });
  }) as typeof globalThis.fetch;
  return { auth, fetch, calls, asked };
}

describe('deleteCfAccount', () => {
  it('posts with the bearer token and the refresh cookie on the web', async () => {
    const h = harness([Response.json({ user_id: USER, outcome: 'deleted' })]);
    const result = await deleteCfAccount({ apiUrl: 'https://api.test/', auth: h.auth, platform: 'web', fetch: h.fetch });
    assert.deepEqual(result, { userId: USER, outcome: 'deleted', keptFor: [] });
    assert.deepEqual(h.calls, [{ url: 'https://api.test/v1/auth/delete-account', authorization: 'Bearer access-1', credentials: 'include', method: 'POST' }]);
  });

  it('sends no cookies from the app and reports what Postgres kept', async () => {
    const h = harness([Response.json({ user_id: USER, outcome: 'anonymized', kept_for: ['public.club_audit.actor_id', 3] })]);
    const result = await deleteCfAccount({ apiUrl: 'https://api.test', auth: h.auth, platform: 'mobile', fetch: h.fetch });
    assert.deepEqual(result.keptFor, ['public.club_audit.actor_id']);
    assert.equal(h.calls[0].credentials, undefined);
  });

  it('retries once with a forced refresh when the token is rejected', async () => {
    const h = harness([Response.json({ error: 'unauthorized' }, { status: 401 }), Response.json({ user_id: USER, outcome: 'absent' })]);
    await deleteCfAccount({ apiUrl: 'https://api.test', auth: h.auth, platform: 'mobile', fetch: h.fetch });
    assert.deepEqual(h.calls.map((call) => call.authorization), ['Bearer access-1', 'Bearer access-2']);
    assert.deepEqual(h.asked[1], { forceRefresh: true, rejectedToken: 'access-1' });
  });

  it('relays the owner refusal without touching anything else', async () => {
    const refusal = { code: 'P0001', message: 'Transfer club ownership before deleting the account: clube' };
    const h = harness([Response.json(refusal, { status: 400 })]);
    await assert.rejects(deleteCfAccount({ apiUrl: 'https://api.test', auth: h.auth, platform: 'web', fetch: h.fetch }), (error) => {
      assert.ok(error instanceof CfAccountDeletionError);
      assert.equal(error.status, 400);
      assert.deepEqual(error.body, refusal);
      return true;
    });
  });

  it('refuses without a session and on an unexpected reply', async () => {
    const signedOut = harness([], [null]);
    await assert.rejects(deleteCfAccount({ apiUrl: 'https://api.test', auth: signedOut.auth, platform: 'web', fetch: signedOut.fetch }), { status: 401 });
    assert.equal(signedOut.calls.length, 0);
    const odd = harness([Response.json({ user_id: USER })]);
    await assert.rejects(deleteCfAccount({ apiUrl: 'https://api.test', auth: odd.auth, platform: 'web', fetch: odd.fetch }), { status: 502 });
  });
});

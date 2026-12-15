import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCfRequest } from './cf-request';

function harness(statuses: number[], tokens: Array<string | null> = ['access-1', 'access-2']) {
  const calls: Array<{ url: string; authorization: string | null; method?: string; body: unknown }> = [];
  const asked: unknown[] = [];
  const request = createCfRequest({
    apiUrl: 'https://api.test/',
    auth: {
      async getAccessToken(options) {
        asked.push(options);
        return tokens.shift() ?? null;
      },
    },
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), authorization: new Headers(init?.headers).get('authorization'), method: init?.method, body: init?.body });
      return Response.json({}, { status: statuses.shift() ?? 500 });
    }) as typeof fetch,
  });
  return { request, calls, asked };
}

describe('createCfRequest', () => {
  it('sends the member token and keeps the request as it was', async () => {
    const h = harness([200]);
    const response = await h.request('/v1/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
    assert.equal(response.status, 200);
    assert.deepEqual(h.calls, [{ url: 'https://api.test/v1/push/subscribe', authorization: 'Bearer access-1', method: 'POST', body: '{"a":1}' }]);
  });

  it('asks for a fresh token once when the Worker refuses the first', async () => {
    const h = harness([401, 200]);
    assert.equal((await h.request('/v1/push/subscribe')).status, 200);
    assert.deepEqual(h.calls.map((call) => call.authorization), ['Bearer access-1', 'Bearer access-2']);
    assert.deepEqual(h.asked, [undefined, { forceRefresh: true, rejectedToken: 'access-1' }]);
  });

  it('keeps the refusal when there is no other token', async () => {
    const h = harness([401, 200], ['access-1', 'access-1']);
    assert.equal((await h.request('/v1/push/subscribe')).status, 401);
    assert.equal(h.calls.length, 1);
  });

  it('answers 401 without a request when nobody is signed in', async () => {
    const h = harness([200], [null]);
    assert.equal((await h.request('/v1/push/subscribe')).status, 401);
    assert.deepEqual(h.calls, []);
  });

  it('stops waiting for a token when the caller gives up', async () => {
    const request = createCfRequest({ apiUrl: 'https://api.test', auth: { getAccessToken: () => new Promise(() => {}) }, fetch: async () => Response.json({}) });
    await assert.rejects(request('/v1/push/subscribe', { signal: AbortSignal.timeout(10) }), { name: 'TimeoutError' });
  });
});

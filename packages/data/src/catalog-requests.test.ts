import assert from 'node:assert/strict';
import test from 'node:test';
import { CatalogRequestsClient } from './catalog-requests';

function transport(reply: (path: string, init?: RequestInit) => Response) {
  const calls: { path: string; init?: RequestInit }[] = [];
  return {
    calls,
    api: {
      request: async (path: string, init?: RequestInit) => {
        calls.push({ path, init });
        return reply(path, init);
      },
    },
  };
}

test('catalog requests read pending games, follow one and post a request', async () => {
  const pending = transport(() => Response.json([{ id: 'a', title: 'Alpha', state: 'queued' }]));
  assert.deepEqual(await new CatalogRequestsClient(pending.api).pending(' alp '), [{ id: 'a', title: 'Alpha', state: 'queued' }]);
  assert.equal(pending.calls[0]?.path, '/api/catalog/requests?q=alp');

  const status = transport(() => Response.json({ id: 'a', title: 'Alpha', state: 'published' }));
  assert.equal((await new CatalogRequestsClient(status.api).status('a')).state, 'published');
  assert.equal(status.calls[0]?.path, '/api/catalog/requests?id=a');

  const posted = transport(() => Response.json({ state: 'queued' }, { status: 202 }));
  assert.deepEqual(await new CatalogRequestsClient(posted.api).request('a'), { ok: true, state: 'queued' });
  assert.equal(posted.calls[0]?.init?.method, 'POST');
  assert.equal(posted.calls[0]?.init?.body, JSON.stringify({ id: 'a' }));

  const limited = transport(() => Response.json({ error: 'Muitas' }, { status: 429 }));
  assert.deepEqual(await new CatalogRequestsClient(limited.api).request('a'), { ok: false, status: 429 });
});

test('catalog requests need an API address', async () => {
  await assert.rejects(new CatalogRequestsClient(null).pending('alpha'));
});

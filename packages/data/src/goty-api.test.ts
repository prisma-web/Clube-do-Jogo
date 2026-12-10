import assert from 'node:assert/strict';
import test from 'node:test';
import { searchGotyCuratedCatalog } from '@clube-do-jogo/domain';
import { GotyDataClient } from './goty';
import type { ApiTransport } from './api';

function fakeTransport(reply: (path: string, init: RequestInit | undefined) => { status: number; body: unknown }) {
  const calls: Array<{ path: string; init: RequestInit | undefined }> = [];
  const transport: ApiTransport = {
    async request(path, init) {
      calls.push({ path, init });
      const { status, body } = reply(path, init);
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    },
  };
  return { transport, calls };
}

test('demo GOTY search reads the curated catalog without the API', async () => {
  const client = new GotyDataClient(null, null, null);
  assert.deepEqual(await client.searchGames({ query: '', includeAllYears: false, isDemo: true }), searchGotyCuratedCatalog(''));
});

test('GOTY search sends the query, the year switch and the limit to the search route', async () => {
  const item = searchGotyCuratedCatalog('')[0];
  const { transport, calls } = fakeTransport(() => ({ status: 200, body: { items: [item], source: 'igdb', only2026: true } }));
  const client = new GotyDataClient(null, null, transport);
  assert.deepEqual(await client.searchGames({ query: 'hades', includeAllYears: true, isDemo: false }), [item]);
  const url = new URL(calls[0].path, 'https://x.test');
  assert.equal(url.pathname, '/api/goty/search-games');
  assert.equal(url.searchParams.get('q'), 'hades');
  assert.equal(url.searchParams.get('includeAllYears'), 'true');
  assert.equal(url.searchParams.get('limit'), '18');
  assert.equal(calls[0].init?.method, 'GET');
});

test('GOTY search surfaces the server message when the catalog fails', async () => {
  const { transport } = fakeTransport(() => ({ status: 503, body: { error: 'Catálogo temporariamente indisponível.' } }));
  const client = new GotyDataClient(null, null, transport);
  await assert.rejects(client.searchGames({ query: 'x', includeAllYears: false, isDemo: false }), /Catálogo temporariamente indisponível|Não foi possível buscar jogos/);
});

test('cover sync walks the batches with the offset the server returns and sums what it updated', async () => {
  const bodies: unknown[] = [];
  const replies = [
    { updated: 3, unmatched: 1, next: 1, remaining: 5 },
    { updated: 2, unmatched: 0, next: 1, remaining: 0 },
  ];
  const { transport, calls } = fakeTransport((_path, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return { status: 200, body: replies[bodies.length - 1] };
  });
  const client = new GotyDataClient(null, null, transport);
  assert.equal(await client.resolveCovers(2026), 5);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].path, '/api/goty/resolve-covers');
  assert.equal(calls[0].init?.method, 'POST');
  assert.deepEqual(bodies, [
    { limit: 20, offset: 0, editionYear: 2026 },
    { limit: 20, offset: 1, editionYear: 2026 },
  ]);
});

test('GOTY API calls without a transport explain what is missing', async () => {
  const client = new GotyDataClient(null, null, null);
  await assert.rejects(client.resolveCovers(2026), /URL da API/);
});

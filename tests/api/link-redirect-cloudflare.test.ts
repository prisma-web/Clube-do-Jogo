import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { NextRequest } from 'next/server';
import type { LinkResolution } from '@clube-do-jogo/data';
import type { LinkSegment } from '@clube-do-jogo/domain';

const HADES = '97431c5e-19e9-53c7-ac5f-a44d485530c8';
const PERSON = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';
const LIST = '6a4f0c2e-8d1b-4e7a-9c3f-2b5d7e9a1c40';

Object.assign(process.env, {
  NODE_ENV: 'production',
  NEXT_PUBLIC_CF_API_URL: 'https://api.clube.example',
  NEXT_PUBLIC_NEON_DATA_API_URL: 'https://ep-club.apirest.sa-east-1.aws.neon.tech/neondb/rest/v1',
});
const catalogAsked: LinkSegment[] = [];
const fetched: string[] = [];
mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
  fetched.push(String(input instanceof Request ? input.url : input));
  return new Response('{}', { status: 500 });
});
mock.module('server-only', { exports: {} });
mock.module('../../apps/web/src/lib/catalog', {
  namedExports: {
    catalogGameLink: async (segment: LinkSegment): Promise<LinkResolution | null> => {
      catalogAsked.push(segment);
      return 'id' in segment && segment.id === HADES ? { id: HADES, slug: 'hades' } : null;
    },
  },
});

const { cfBackend } = await import('../../apps/web/src/lib/cf-backend');
const { proxy } = await import('../../apps/web/src/proxy');

const open = (path: string) => proxy(new NextRequest(`https://clube.example${path}`, { headers: { 'sec-fetch-dest': 'document' } }));

test('in production settings an old game link answers 308 from the catalog alone', async () => {
  assert.ok(cfBackend, 'the test runs with the Cloudflare backend');
  catalogAsked.length = 0;
  fetched.length = 0;
  const response = await open(`/jogos/${HADES}/registros?aba=mes`);
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('location'), 'https://clube.example/jogos/hades/registros?aba=mes');
  assert.deepEqual(catalogAsked, [{ id: HADES }]);
  assert.deepEqual(fetched, [], 'the club database is never asked');
});

test('in production settings profiles and lists are left to the page, so visitors never wake the club database', async () => {
  for (const path of [`/perfil/${PERSON}`, `/perfil/${PERSON}/resenhas`, `/listas/${LIST}`, '/perfil/Lia-Torres']) {
    catalogAsked.length = 0;
    fetched.length = 0;
    const response = await open(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('location'), null, path);
    assert.deepEqual([catalogAsked, fetched], [[], []], path);
  }
});

test('in production settings a canonical game path costs no lookup at all', async () => {
  catalogAsked.length = 0;
  fetched.length = 0;
  const response = await open('/jogos/hades');
  assert.equal(response.status, 200);
  assert.deepEqual([catalogAsked, fetched], [[], []]);
});

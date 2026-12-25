import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLinkSegment, type LinkSegment } from '@clube-do-jogo/domain';
import { createNeonDatabasePort } from './adapters/neon-postgrest';
import { linkResolution, resolveLinkInDatabase } from './links';

const POSTGREST = 'https://ep-club.apirest.sa-east-1.aws.neon.tech/neondb/rest/v1';
const PERSON = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';

type Reply = { status: number; body: unknown };

function neon(reply: Reply) {
  const sent: Array<{ url: URL; method: string; body: unknown }> = [];
  const db = createNeonDatabasePort({
    postgrestUrl: POSTGREST,
    getAccessToken: async () => 'access-1',
    fetch: async (input, init) => {
      sent.push({ url: new URL(String(input)), method: init?.method ?? 'GET', body: JSON.parse(String(init?.body ?? 'null')) });
      return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } });
    },
  });
  return { db, sent };
}

const segment = (raw: string): LinkSegment => {
  const parsed = parseLinkSegment(raw);
  assert.ok(parsed, raw);
  return parsed;
};

test('a slug is resolved by the resolve_link RPC over the Neon Data API', async () => {
  const { db, sent } = neon({ status: 200, body: { id: PERSON, slug: 'lia-torres' } });
  assert.deepEqual(await resolveLinkInDatabase(db, 'perfil', segment('Lia-Torres')), { id: PERSON, slug: 'lia-torres' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url.pathname, '/neondb/rest/v1/rpc/resolve_link');
  assert.equal(sent[0].method, 'POST');
  assert.deepEqual(sent[0].body, { link_kind: 'perfil', segment: 'lia-torres' });
});

test('an old UUID link asks for the current slug, and a hidden record resolves to nothing', async () => {
  const found = neon({ status: 200, body: { id: PERSON, slug: 'lia-torres' } });
  assert.deepEqual(await resolveLinkInDatabase(found.db, 'perfil', segment(PERSON)), { id: PERSON, slug: 'lia-torres' });
  assert.deepEqual(found.sent[0].body, { link_kind: 'perfil', segment: PERSON });
  const hidden = neon({ status: 200, body: null });
  assert.equal(await resolveLinkInDatabase(hidden.db, 'lista', segment('rpgs-que-mudaram-minha-vida')), null);
});

test('before the migration lands, UUID links still open and slugs find nothing', async () => {
  const missing = { status: 404, body: { code: 'PGRST202', message: 'Could not find the function public.resolve_link', details: null, hint: null } };
  assert.deepEqual(await resolveLinkInDatabase(neon(missing).db, 'jogo', segment(PERSON)), { id: PERSON, slug: null });
  assert.equal(await resolveLinkInDatabase(neon(missing).db, 'jogo', segment('hades-ii')), null);
});

test('other database failures are not mistaken for a missing record', async () => {
  const failure = { status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null } };
  await assert.rejects(resolveLinkInDatabase(neon(failure).db, 'jogo', segment('hades-ii')), { code: '57014' });
});

test('only a well-formed answer becomes a resolution', () => {
  assert.deepEqual(linkResolution({ id: PERSON, slug: 'lia-torres' }), { id: PERSON, slug: 'lia-torres' });
  assert.deepEqual(linkResolution({ id: PERSON, slug: null }), { id: PERSON, slug: null });
  assert.deepEqual(linkResolution({ id: PERSON, slug: '../admin' }), { id: PERSON, slug: null });
  assert.equal(linkResolution({ slug: 'lia-torres' }), null);
  assert.equal(linkResolution('lia-torres'), null);
});

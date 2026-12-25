import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { LinkResolution } from '@clube-do-jogo/data';
import type { LinkSegment } from '@clube-do-jogo/domain';
import { createNeonDatabasePort } from '../../packages/data/src/adapters/neon-postgrest';

const HADES = '97431c5e-19e9-53c7-ac5f-a44d485530c8';
const PERSON = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';
const CUSTOM = '6a4f0c2e-8d1b-4e7a-9c3f-2b5d7e9a1c40';
const catalogAsked: LinkSegment[] = [];

mock.module('server-only', { exports: {} });
mock.module('../../apps/web/src/lib/catalog', {
  namedExports: {
    catalogGameLink: async (segment: LinkSegment): Promise<LinkResolution | null> => {
      catalogAsked.push(segment);
      const hades = ('id' in segment && segment.id === HADES) || ('slug' in segment && ['hades', 'hades-1'].includes(segment.slug));
      return hades ? { id: HADES, slug: 'hades' } : null;
    },
  },
});

const { canonicalLinkRedirect } = await import('../../apps/web/src/lib/link-redirect');

function clubDatabase(answer: { status: number; body: unknown }) {
  const asked: unknown[] = [];
  const db = createNeonDatabasePort({
    postgrestUrl: 'https://ep-club.apirest.sa-east-1.aws.neon.tech/neondb/rest/v1',
    getAccessToken: async () => 'member-token',
    fetch: async (_input, init) => {
      asked.push(JSON.parse(String(init?.body ?? 'null')));
      return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } });
    },
  });
  return { db, asked };
}

const page = (path: string) => new URL(`https://clube.example${path}`);
const documentRequest = new Headers({ 'sec-fetch-dest': 'document' });
const target = (url: URL | null) => url && `${url.origin}${url.pathname}${url.search}`;

test('an old game link answers with the canonical path and keeps the sub-page and the query', async () => {
  assert.equal(target(await canonicalLinkRedirect(page(`/jogos/${HADES}/registros?aba=mes&x=1`), documentRequest, null)), 'https://clube.example/jogos/hades/registros?aba=mes&x=1');
  assert.equal(target(await canonicalLinkRedirect(page('/jogos/Hades'), documentRequest, null)), 'https://clube.example/jogos/hades');
  assert.equal(target(await canonicalLinkRedirect(page('/jogos/HADES-1'), documentRequest, null)), 'https://clube.example/jogos/hades', 'a retired slug moves to the current one');
});

test('a path that already looks canonical costs no lookup', async () => {
  catalogAsked.length = 0;
  const club = clubDatabase({ status: 200, body: { id: PERSON, slug: 'lia-torres' } });
  assert.equal(await canonicalLinkRedirect(page('/jogos/hades-1'), documentRequest, club.db), null, 'the page itself moves a lowercase retired slug');
  assert.equal(await canonicalLinkRedirect(page('/jogos/hades/registros?aba=mes'), documentRequest, club.db), null);
  assert.equal(await canonicalLinkRedirect(page('/perfil/lia-torres'), documentRequest, club.db), null);
  assert.deepEqual([catalogAsked, club.asked], [[], []]);
  assert.equal(target(await canonicalLinkRedirect(page('/jogos/hades%2D1'), documentRequest, null)), 'https://clube.example/jogos/hades', 'an encoded path is looked up');
});

test('the canonical path, client navigations, prefetches and unknown links are left alone', async () => {
  assert.equal(await canonicalLinkRedirect(page('/jogos/hades'), documentRequest, null), null);
  assert.equal(await canonicalLinkRedirect(page(`/jogos/${HADES}`), new Headers({ rsc: '1' }), null), null);
  assert.equal(await canonicalLinkRedirect(page(`/jogos/${HADES}`), new Headers({ 'sec-fetch-dest': 'empty' }), null), null);
  assert.equal(await canonicalLinkRedirect(page('/jogos/nao-existe'), documentRequest, null), null);
  assert.equal(await canonicalLinkRedirect(page('/jogos'), documentRequest, null), null);
  assert.equal(await canonicalLinkRedirect(page('/c/clube/jogos/hades'), documentRequest, null), null);
});

test('profiles and lists resolve in the club database as the requester, and only redirect to a path built here', async () => {
  const found = clubDatabase({ status: 200, body: { id: PERSON, slug: 'lia-torres' } });
  assert.equal(target(await canonicalLinkRedirect(page(`/perfil/${PERSON}/resenhas`), documentRequest, found.db)), 'https://clube.example/perfil/lia-torres/resenhas');
  assert.deepEqual(found.asked, [{ link_kind: 'perfil', segment: PERSON }]);

  const hostile = clubDatabase({ status: 200, body: { id: PERSON, slug: '//evil.example' } });
  assert.equal(await canonicalLinkRedirect(page(`/perfil/${PERSON}`), documentRequest, hostile.db), null, 'an invalid slug never becomes a location');

  const hidden = clubDatabase({ status: 200, body: null });
  assert.equal(await canonicalLinkRedirect(page('/listas/rpgs-que-mudaram-minha-vida'), documentRequest, hidden.db), null);
  assert.equal(await canonicalLinkRedirect(page(`/listas/${PERSON}`), documentRequest, null), null, 'without a club database the page resolves the link itself');
});

test('the old schema and a failing database leave the page to open normally', async () => {
  const oldSchema = clubDatabase({ status: 404, body: { code: 'PGRST202', message: 'no resolve_link' } });
  assert.equal(await canonicalLinkRedirect(page(`/perfil/${PERSON}`), documentRequest, oldSchema.db), null);
  const down = clubDatabase({ status: 503, body: { message: 'compute time quota exceeded' } });
  const warn = mock.method(console, 'warn', () => undefined);
  assert.equal(await canonicalLinkRedirect(page(`/perfil/${PERSON}`), documentRequest, down.db), null);
  assert.equal(warn.mock.callCount(), 1);
  warn.mock.restore();
});

test('custom club games skip the catalog and resolve in the club database', async () => {
  catalogAsked.length = 0;
  const custom = clubDatabase({ status: 200, body: { id: CUSTOM, slug: 'meu-jogo--clube-retro' } });
  assert.equal(target(await canonicalLinkRedirect(page('/jogos/Meu-Jogo--Clube-Retro'), documentRequest, custom.db)), 'https://clube.example/jogos/meu-jogo--clube-retro');
  assert.deepEqual(catalogAsked, []);
  const byId = clubDatabase({ status: 200, body: { id: CUSTOM, slug: 'meu-jogo--clube-retro' } });
  assert.equal(target(await canonicalLinkRedirect(page(`/jogos/${CUSTOM}`), documentRequest, byId.db)), 'https://clube.example/jogos/meu-jogo--clube-retro');
});

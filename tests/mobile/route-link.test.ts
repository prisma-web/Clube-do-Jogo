import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { knownLinkTarget, linkQuery, routeLinkOf } from '@clube-do-jogo/client';
import { createDataClient, type LinkResolution } from '@clube-do-jogo/data';
import { gameHref, profilePath, rememberedLink, visitorLabels } from '@clube-do-jogo/domain';

const HADES = '97431c5e-19e9-53c7-ac5f-a44d485530c8';
const PERSON = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';
const hadWindow = 'window' in globalThis;

before(() => {
  if (!hadWindow) Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
});
after(() => {
  if (!hadWindow) Reflect.deleteProperty(globalThis, 'window');
  onlineManager.setOnline(true);
});

function sessionAnswering(reply: () => Response) {
  const asked: string[] = [];
  const dataClient = createDataClient({ api: { request: async (path: string) => (asked.push(path), reply()) } });
  return { session: { ready: true, isDemo: false, userId: null, sessionEpoch: 1, dataClient }, asked };
}

async function settle(segment: string, reply: () => Response) {
  const { session, asked } = sessionAnswering(reply);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver<LinkResolution | null, Error>(client, linkQuery(session, 'perfil', segment));
  const settled = new Promise<void>((resolve) => {
    const stop = observer.subscribe((result) => {
      if (result.fetchStatus !== 'fetching') {
        stop();
        resolve();
      }
    });
  });
  await settled;
  return { link: routeLinkOf(segment, null, observer.getCurrentResult(), false), asked };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('a link built in the app carries its id, so the page opens without asking the server', () => {
  assert.equal(gameHref({ id: HADES, slug: 'hades' }), '/jogos/hades');
  assert.deepEqual(knownLinkTarget('jogo', 'hades'), { id: HADES, slug: 'hades' });
  assert.deepEqual(knownLinkTarget('jogo', HADES.toUpperCase()), { id: HADES, slug: 'hades' }, 'an old UUID link also knows its readable form');
  profilePath({ id: PERSON, slug: 'lia-torres' });
  const link = routeLinkOf('lia-torres', knownLinkTarget('perfil', 'lia-torres'), { data: undefined, isSuccess: false, isError: false, error: null, fetchStatus: 'idle', refetch: async () => { throw new Error('not asked'); } }, false);
  assert.deepEqual([link.id, link.missing, link.error, link.offline], [PERSON, false, null, false]);
  assert.equal(knownLinkTarget('jogo', 'hades-ii'), null, 'a slug never rendered is still looked up');
});

test('a slug resolved once is remembered for the next visit', async () => {
  const { link, asked } = await settle('caio-prado', () => json(200, { id: PERSON, slug: 'caio-prado' }));
  assert.deepEqual([link.id, link.missing, link.error], [PERSON, false, null]);
  assert.deepEqual(asked, ['/api/links/perfil/caio-prado']);
  assert.deepEqual(rememberedLink('perfil', { slug: 'caio-prado' }), { id: PERSON, slug: 'caio-prado' });
});

test('only a 404 reads as not found; a paused or failing server is an error with retry', async () => {
  const missing = await settle('ninguem', () => json(404, { error: 'Link não encontrado.' }));
  assert.deepEqual([missing.link.id, missing.link.missing, missing.link.error], [null, true, null]);
  const paused = await settle('pausado', () => json(429, { error: visitorLabels.paused }));
  assert.deepEqual([paused.link.missing, paused.link.error?.message], [false, visitorLabels.paused]);
  const down = await settle('fora-do-ar', () => json(503, { error: visitorLabels.failed }));
  assert.deepEqual([down.link.missing, down.link.error?.message], [false, visitorLabels.failed]);
});

test('offline, a link waiting for the server says so instead of not found', async () => {
  onlineManager.setOnline(false);
  const { session } = sessionAnswering(() => json(200, { id: PERSON, slug: 'sem-rede' }));
  const client = new QueryClient();
  const observer = new QueryObserver<LinkResolution | null, Error>(client, linkQuery(session, 'perfil', 'sem-rede'));
  const stop = observer.subscribe(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const link = routeLinkOf('sem-rede', null, observer.getCurrentResult(), false);
  stop();
  onlineManager.setOnline(true);
  assert.deepEqual([link.id, link.missing, link.offline, link.error], [null, false, true, null]);
  const uuid = routeLinkOf(PERSON, null, observer.getCurrentResult(), false);
  assert.deepEqual([uuid.id, uuid.offline], [PERSON, false], 'a cached profile opened by its id never waits');
});

import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { openWebRoutes } from '../fixtures/web-routes';

const HOUR = 60 * 60_000;
const SECRET = 'visitor-limit-secret';

mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
let now = Date.UTC(2026, 11, 21, 12);
mock.timers.enable({ apis: ['Date'], now });
const web = await openWebRoutes('cloudflare');
process.env.VISITOR_LIMIT_SECRET = SECRET;
const { clubMetadata } = await import('../../apps/web/src/lib/share-preview/pages');

const CARD = { name: 'Clube Indie', art: 3, version: 'v1', picture: null };
let cards: Record<string, typeof CARD>;
web.state.rpcs.public_club_card = ({ club_slug }) => cards[String(club_slug)] ?? null;

beforeEach(() => {
  mock.timers.setTime((now += HOUR));
  cards = { 'clube-indie': CARD };
  Object.assign(web.state, { refuseTokenless: true, visitorVerdict: 'ok', visitorsCounted: 0, data: [] });
});

interface Preview { title?: string; openGraph?: { title: string; images: Array<{ url: string }> } }
const preview = async (slug: string) => (await clubMetadata(slug)) as Preview;

async function imageAt(url: string) {
  const path = new URL(url).pathname;
  const { shareImageResponse } = await import('../../apps/web/src/lib/share-preview/respond');
  return shareImageResponse(new Request(url), path.split('/').slice(3));
}

test('the shared club link carries the name and a picture although the Data API refuses calls without a token', async () => {
  const { title, openGraph } = await preview('clube-indie');
  assert.equal(title, 'Clube Indie');
  assert.ok(openGraph?.title.includes('Clube Indie'));
  const url = openGraph?.images[0].url ?? '';
  assert.match(url, /^https:\/\/clube\.test\/api\/og\/clube\/clube-indie\/[0-9a-f]+\.jpg$/);
  const picture = await imageAt(url);
  assert.deepEqual([picture.status, picture.headers.get('content-type')], [200, 'image/jpeg']);
  assert.deepEqual(web.state.data, ['service POST rpc/public_club_card']);
});

test('a link shared many times reads the club once an hour, and shows a new name at the next', async () => {
  for (let visit = 0; visit < 50; visit += 1) assert.equal((await preview('clube-indie')).title, 'Clube Indie');
  assert.deepEqual([web.state.data.length, web.state.visitorsCounted], [1, 1]);
  cards['clube-indie'] = { ...CARD, name: 'Clube Novo', version: 'v2' };
  mock.timers.setTime((now += HOUR));
  assert.equal((await preview('clube-indie')).title, 'Clube Novo');
});

test('an archived or missing club gives the neutral card', async () => {
  const { title, openGraph } = await preview('arquivado');
  assert.equal(title, undefined);
  assert.equal(openGraph?.title, 'Clube do Jogo');
});

test('a visitor over the limit never reaches the club database', async () => {
  web.state.visitorVerdict = 'client';
  assert.deepEqual(await preview('clube-indie'), {});
  assert.deepEqual(web.state.data, []);
  web.state.visitorVerdict = 'ok';
  assert.equal((await preview('clube-indie')).title, 'Clube Indie', 'a refusal is not kept');
});

test('when the Worker cannot count visitors, the club link still has its card until this server reaches the limit', async () => {
  web.state.visitorVerdict = null;
  for (let read = 0; read < 60; read += 1) {
    cards[`clube-${read}`] = CARD;
    assert.equal((await preview(`clube-${read}`)).title, 'Clube Indie', `read ${read + 1}`);
  }
  assert.deepEqual(await preview('clube-indie'), {});
  assert.equal(web.state.data.length, 60);
});

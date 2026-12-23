import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { ClubRpcError, DataClient } from '@clube-do-jogo/data';
import { visitorLabels } from '@clube-do-jogo/domain';
import { INVITE, openWebRoutes } from '../fixtures/web-routes';

mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
let now = Date.UTC(2026, 11, 21, 12);
mock.timers.enable({ apis: ['Date'], now });
const web = await openWebRoutes('cloudflare');
process.env.VISITOR_LIMIT_SECRET = 'visitor-limit-secret';
const { inviteMetadata, listMetadata, profileMetadata } = await import('../../apps/web/src/lib/share-preview/pages');
const { shareImageResponse } = await import('../../apps/web/src/lib/share-preview/respond');

const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CLUB = 'c0000000-0000-4000-8000-000000000001';
const [OPEN, LOCKED, MISSING] = [id(2, 1), id(2, 2), id(2, 99)];
const PRIVATE_LIST = id(3, 2);
const LOCKED_LIST = id(3, 3);
const LIST = id(3, 1);
const game = (n: number, club: string | null = null) => ({ id: id(1, n), title: club ? 'Segredo do clube' : `Jogo ${n}`, image_url: null, custom_club_id: club });
const items = [{ position: 1, note: null, game: game(1) }, { position: 2, note: null, game: game(9, CLUB) }];
const lists = [
  { id: LIST, owner_id: OPEN, title: 'Terror', description: null, visibility: 'public', items },
  { id: PRIVATE_LIST, owner_id: OPEN, title: 'Segredo', description: null, visibility: 'private', items },
  { id: LOCKED_LIST, owner_id: LOCKED, title: 'Segredo', description: null, visibility: 'public', items },
];
let locked: string[];
let invite: () => unknown;
const INVITATION = { club: { name: 'Clube Indie', slug: 'clube-indie' }, member_count: 3, members: [{ name: 'Segredo', avatar_url: null }], inviter: { name: 'Segredo', avatar_url: null }, expires_at: null, membership: null, requires_email: false };
web.state.tables = {
  game_lists: (filters) => lists.filter((row) => filters.get('id') === `eq.${row.id}` && filters.get('visibility') === `eq.${row.visibility}`),
  favorite_games: () => [
    { game: game(1), position: 1, hidden: false, created_at: '' },
    { game: { ...game(2), title: 'Segredo' }, position: null, hidden: true, created_at: '' },
    { game: game(9, CLUB), position: 2, hidden: false, created_at: '' },
  ],
};
web.state.rpcs = {
  public_profile: ({ target_user }) =>
    [OPEN, LOCKED].includes(target_user as string)
      ? { id: target_user, name: target_user === OPEN ? 'Paula' : 'Segredo', bio: null, avatar_url: null, can_view: true, profile_locked: locked.includes(target_user as string) }
      : null,
  public_club_card: () => ({ name: 'Clube Indie', art: 3, version: 'v1', picture: null }),
  preview_club_invite: () => invite(),
};

beforeEach(() => {
  mock.timers.setTime((now += 24 * 60 * 60_000));
  locked = [LOCKED];
  invite = () => INVITATION;
  Object.assign(web.state, { refuseTokenless: true, visitorVerdict: 'ok', data: [] });
  web.visitWith({});
});

interface Preview {
  title?: string;
  openGraph?: { title: string; description: string; url: string; images: Array<{ url: string }> };
}
const pages = { perfil: profileMetadata, lista: listMetadata };
const preview = async (kind: keyof typeof pages, target: string) => (await pages[kind](target)) as Preview;
const imageAt = (url: string) => shareImageResponse(new Request(url), new URL(url).pathname.split('/').slice(3));

test('the shared link of a public list or profile carries its name and its picture', async () => {
  for (const [kind, target, name] of [['lista', LIST, 'Terror'], ['perfil', OPEN, 'Paula']] as const) {
    const { title, openGraph } = await preview(kind, target);
    assert.equal(title, name);
    assert.ok(openGraph?.title.includes(name));
    assert.doesNotMatch(JSON.stringify(openGraph), /Segredo/);
    const url = openGraph?.images[0].url ?? '';
    assert.ok(url.startsWith(`https://clube.test/api/og/${kind}/${target}/`), url);
    const picture = await imageAt(url);
    assert.deepEqual([picture.status, picture.headers.get('content-type'), picture.headers.get('cache-control')], [200, 'image/jpeg', 'private, no-store']);
  }
});

test('the club game is not counted in the preview of the list', async () => {
  assert.match((await preview('lista', LIST)).openGraph?.description ?? '', /\b1 jogo\b/);
});

test('a closed profile or list has the neutral card and picture of one that does not exist', async () => {
  for (const [kind, closed] of [['perfil', LOCKED], ['lista', PRIVATE_LIST], ['lista', LOCKED_LIST]] as const) {
    const answer = async (target: string) => {
      const metadata = JSON.stringify(await preview(kind, target)).replaceAll(target, 'ID');
      const picture = await imageAt(`https://clube.test/api/og/${kind}/${target}/1.jpg`);
      return { metadata, picture: [picture.status, picture.headers.get('location'), picture.headers.get('cache-control')] };
    };
    const missing = await answer(MISSING);
    assert.match(missing.metadata, /Clube do Jogo/);
    assert.deepEqual(await answer(closed), missing, `${kind} ${closed}`);
  }
});

test('a profile that locks loses its card and its picture on the next read', async () => {
  const url = (await preview('perfil', OPEN)).openGraph?.images[0].url ?? '';
  locked = [OPEN];
  assert.equal((await preview('perfil', OPEN)).title, undefined);
  const picture = await imageAt(url);
  assert.equal(picture.status, 307);
  assert.match(picture.headers.get('location') ?? '', /\/api\/og\/site\//);
});

test('moving inside the site does not spend the visitors’ database time on a card nobody sees', async () => {
  web.visitWith({ 'sec-fetch-dest': 'empty' });
  assert.deepEqual([await preview('perfil', OPEN), await preview('lista', LIST), web.state.data], [{}, {}, []]);
  web.visitWith({ 'sec-fetch-dest': 'document' });
  assert.equal((await preview('perfil', OPEN)).title, 'Paula');
});

test('with the visitors’ database time spent, the link keeps the site card and the database is left alone', async () => {
  let last = await preview('perfil', OPEN);
  const url = last.openGraph?.images[0].url ?? '';
  for (let step = 0; step < 200 && last.title; step += 1) {
    mock.timers.setTime((now += 5 * 60_000));
    last = await preview('perfil', OPEN);
  }
  web.state.data = [];
  assert.deepEqual([last, await preview('perfil', MISSING), await preview('lista', LIST)], [{}, {}, {}]);
  assert.match((await imageAt(url)).headers.get('location') ?? '', /\/api\/og\/site\//);
  assert.deepEqual(web.state.data, []);
});

const ask = (token: string) => web.call({ route: 'api/invites/[token]', params: { token }, as: 'visitor', status: 200 });
const reader = new DataClient({ clubId: null, api: { request: async (path: string) => ask(decodeURIComponent(path.split('/').at(-1)!)) } });

test('someone without an account sees the invite, on the page and in the shared link', async () => {
  const invitation = await reader.explore.readPublicInvite(INVITE);
  assert.deepEqual([invitation?.club.name, invitation?.member_count], ['Clube Indie', 3]);
  assert.doesNotMatch(JSON.stringify(invitation), /Segredo/);
  assert.deepEqual(web.state.data, ['service POST rpc/preview_club_invite']);
  const { title, openGraph } = (await inviteMetadata(INVITE)) as Preview;
  assert.equal(openGraph?.description, 'Você recebeu um convite · 3 membros');
  assert.equal(title, 'Convite para Clube Indie');
  assert.match(openGraph?.images[0].url ?? '', /\/api\/og\/clube\/clube-indie\//);
});

test('an unknown or malformed invite does not exist, and an expired one says so', async () => {
  invite = () => null;
  assert.equal(await reader.explore.readPublicInvite(INVITE), null);
  assert.equal((await ask('curto')).status, 404);
  assert.deepEqual(web.state.data, []);
  invite = () => {
    throw new ClubRpcError('Este convite expirou. Peça um novo.', 'invite_expired');
  };
  await assert.rejects(reader.explore.readPublicInvite(INVITE), { message: 'Este convite expirou. Peça um novo.' });
});

test('guessing invites spends the visitor limit and the visitors’ database time', async () => {
  web.state.visitorVerdict = 'client';
  assert.equal((await ask(INVITE)).status, 429);
  assert.deepEqual(web.state.data, []);
  web.state.visitorVerdict = 'ok';
  let answer = await ask(INVITE);
  for (let minute = 0; minute < 200 && answer.status === 200; minute += 1) {
    mock.timers.setTime((now += 60_000));
    answer = await ask(INVITE);
  }
  assert.deepEqual([answer.status, await answer.json()], [429, { error: visitorLabels.paused }]);
});

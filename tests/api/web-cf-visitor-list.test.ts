import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { openWebRoutes } from '../fixtures/web-routes';

mock.method(console, 'error', () => undefined);
const web = await openWebRoutes('cloudflare');
const { DataClient } = await import('@clube-do-jogo/data');
const { readListDetail } = await import('@clube-do-jogo/client');
const { cloudflareBackend } = await import('@clube-do-jogo/domain/auth');
const { createWebCfPorts } = await import('../../apps/web/src/lib/cf-ports');

const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CLUB = 'c0000000-0000-4000-8000-000000000001';
const [OPEN, LOCKED, DELETED] = [id(2, 1), id(2, 2), id(2, 3)];
const game = (n: number, custom_club_id: string | null = null) => ({ id: id(1, n), title: `Jogo ${n}`, image_url: null, release_year: 2020, platforms: [], description: `Sinopse ${n}`, custom_club_id });
const item = (position: number, custom_club_id: string | null = null) => ({ position, note: `Nota ${position}`, game: game(position, custom_club_id) });
const list = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(3, n), owner_id: OPEN, title: `Lista ${n}`, description: null, ranked: true, visibility: 'public', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', items: [item(1)], ...extra,
});

let lists: ReturnType<typeof list>[];
web.state.tables = {
  game_lists: (filters) => lists.filter((row) => filters.get('id') === `eq.${row.id}` && (!filters.has('visibility') || filters.get('visibility') === `eq.${row.visibility}`)),
};
web.state.rpcs = {
  public_profile: ({ target_user }) =>
    [OPEN, LOCKED].includes(target_user as string)
      ? { id: target_user, name: 'Paulo', avatar_url: null, avatar_crop: null, bio: 'Bio', can_view: target_user === OPEN, profile_locked: target_user === LOCKED }
      : null,
};

const signedOut: typeof fetch = async (input, init) =>
  new URL(new Request(input, init).url).pathname.startsWith('/v1/auth/') ? Response.json({ error: 'no_session' }, { status: 401 }) : fetch(input, init);
const ports = createWebCfPorts(cloudflareBackend(process.env.NEXT_PUBLIC_CF_API_URL, process.env.NEXT_PUBLIC_NEON_DATA_API_URL)!, { fetch: signedOut });
const ask = (listId: string) => web.call({ route: 'api/lists/[id]', params: { id: listId }, as: 'visitor', status: 200 });
const dataClient = new DataClient({
  clubId: null,
  port: ports.port(null),
  api: { request: async (path: string) => ask(decodeURIComponent(path.split('/').at(-1)!)) },
});
const visitor = { userId: null, dataClient, dataPort: () => ports.port(null) };

beforeEach(() => {
  Object.assign(web.state, { refuseTokenless: true, databaseDown: false, data: [] });
  lists = [list(1)];
});

test('a visitor opens a public list although the Data API refuses calls without a token', async () => {
  lists = [list(1, { items: [item(2), item(1)] })];
  const found = await readListDetail(visitor, id(3, 1));
  assert.equal(found?.list.title, 'Lista 1');
  assert.deepEqual(found?.owner, { id: OPEN, name: 'Paulo', avatar_url: null, avatar_crop: null });
  assert.deepEqual(found?.items.map(({ game: { title, description }, position, note }) => [title, description, position, note]), [
    ['Jogo 1', 'Sinopse 1', 1, 'Nota 1'],
    ['Jogo 2', 'Sinopse 2', 2, 'Nota 2'],
  ]);
});

test('every list a visitor may not read gets the same answer as one that does not exist', async () => {
  lists = [
    list(1, { visibility: 'private' }),
    list(2, { visibility: 'followers' }),
    list(3, { owner_id: LOCKED }),
    list(4, { owner_id: DELETED }),
    list(5, { items: [item(1, CLUB), item(2, CLUB)] }),
    list(6, { visibility: 'private', owner_id: LOCKED }),
  ];
  const answer = async (listId: string) => {
    const response = await ask(listId);
    return { status: response.status, headers: [...response.headers], body: await response.text(), reads: web.state.data };
  };
  const missing = await answer(id(3, 99));
  assert.equal(missing.status, 404);
  assert.deepEqual(JSON.parse(missing.body), { error: 'Lista não encontrada.' });
  for (const row of lists) {
    assert.deepEqual(await answer(row.id), missing, `${row.title} ${row.visibility}`);
    assert.equal(await readListDetail(visitor, row.id), null, row.title);
  }
  const { reads: _reads, ...malformed } = await answer('nao-e-um-id');
  const { reads: _missingReads, ...expected } = missing;
  assert.deepEqual(malformed, expected);
});

test('a public list hides the games of a closed club, and leaves no gap where they were', async () => {
  lists = [list(1, { items: [item(1), item(2, CLUB), item(3)] })];
  const response = await ask(id(3, 1));
  const body = await response.text();
  assert.doesNotMatch(body, /Jogo 2|Sinopse 2|Nota 2|c0000000/);
  assert.deepEqual(JSON.parse(body).items.map((entry: { position: number }) => entry.position), [1, 2]);
});

test('an empty public list opens empty', async () => {
  lists = [list(1, { items: [] })];
  assert.deepEqual((await readListDetail(visitor, id(3, 1)))?.items, []);
});

test('a list made private closes on the next read, because nobody keeps a copy', async () => {
  const open = await ask(id(3, 1));
  assert.deepEqual([open.status, open.headers.get('cache-control')], [200, 'private, no-store']);
  lists = [list(1, { visibility: 'private' })];
  assert.equal((await ask(id(3, 1))).status, 404);
  assert.deepEqual([...web.state.dataCache.keys()].filter((key) => !key.startsWith('visitor-database,')), []);
});

test('with the club database down the visitor sees a failure, not a missing list', async () => {
  web.state.databaseDown = true;
  const response = await ask(id(3, 1));
  assert.deepEqual([response.status, response.headers.get('cache-control')], [503, 'private, no-store']);
  await assert.rejects(readListDetail(visitor, id(3, 1)), /Tente de novo em alguns instantes\./);
});

test('a signed-in caller of the route is answered with their own token', async () => {
  const response = await web.call({ route: 'api/lists/[id]', params: { id: id(3, 1) }, as: 'member', status: 200 });
  assert.equal(response.status, 200);
  assert.deepEqual([...new Set(web.state.data.map((read) => read.split(' ')[0]))], ['member']);
});

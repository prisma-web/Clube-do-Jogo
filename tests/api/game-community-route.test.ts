import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const GAME = '0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11';
const SHARED = 'public, s-maxage=120, stale-while-revalidate=600';
let answer: { data: unknown; error: unknown } = { data: null, error: null };
let calls: Array<{ session: string; name: string; body: Record<string, unknown> }> = [];

const client = (session: string) => ({
  rpc: async (name: string, body: Record<string, unknown>) => {
    calls.push({ session, name, body });
    return answer;
  },
});
mock.module('../../apps/web/src/lib/supabase/server', {
  exports: { createClient: async () => client('request'), createVisitorClient: () => client('visitor'), getRequestClaims: async () => null },
});
mock.method(console, 'error', () => undefined);

const routes = {
  reviews: import('../../apps/web/src/app/api/games/[id]/reviews/route'),
  lists: import('../../apps/web/src/app/api/games/[id]/lists/route'),
};
type Route = keyof typeof routes;
const NAMES: Record<Route, string> = { reviews: 'public_game_reviews', lists: 'public_game_lists' };
const get = async (route: Route, query = '', id = GAME, headers: Record<string, string> = {}) =>
  (await routes[route]).GET(new Request(`https://clube.test/api/games/${id}/${route}${query}`, { headers }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  calls = [];
  answer = { data: { items: [{ id: 'a' }], has_more: true }, error: null };
});

for (const route of ['reviews', 'lists'] as const) {
  test(`${route}: a visitor gets the shared copy, a member their own`, async () => {
    const visitor = await get(route, '?anonymous=1&offset=6');
    assert.deepEqual([visitor.status, visitor.headers.get('cache-control')], [200, SHARED]);
    assert.deepEqual(await visitor.json(), { items: [{ id: 'a' }], hasMore: true });
    const member = await get(route, '', GAME, { authorization: 'Bearer member' });
    assert.equal(member.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(calls.map(({ session, name, body }) => [session, name, body.target_game, body.page_offset]), [
      ['visitor', NAMES[route], GAME, 6],
      ['request', NAMES[route], GAME, 0],
    ]);
  });

  test(`${route}: the function not existing yet is an empty page that nobody caches`, async () => {
    answer = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    const response = await get(route, '?anonymous=1');
    assert.deepEqual([response.status, await response.json(), response.headers.get('cache-control')], [200, { items: [], hasMore: false }, 'private, no-store']);
  });

  test(`${route}: a failure is a 503 without details, and odd requests never reach the database`, async () => {
    answer = { data: null, error: { code: 'XX000', message: 'segredo do banco' } };
    const down = await get(route, '?anonymous=1');
    assert.deepEqual([down.status, down.headers.get('cache-control')], [503, 'private, no-store']);
    assert.ok(!(await down.text()).includes('segredo'));
    calls = [];
    for (const query of ['?offset=-1', '?offset=1.5', '?offset=x', '?offset=100000']) assert.equal((await get(route, query)).status, 400, query);
    assert.equal((await get(route, '', 'not-a-uuid')).status, 400);
    assert.deepEqual(calls, []);
  });
}

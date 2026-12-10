import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { dayKey, shiftDay } from '@clube-do-jogo/domain';

const SECRET = 'segredo-do-cron';
const signals = [
  { game_id: 'hot', score: '9', people: 4 },
  { game_id: 'pair', score: '2', people: 2 },
  { game_id: 'alone', score: '50', people: 1 },
];
let calls: Array<{ name: string; args: unknown }> = [];
let saveError: unknown = null;
let catalogDown = false;
let searches: Array<{ sort?: string; limit?: number }> = [];

mock.module('../../apps/web/src/lib/server-secret', { exports: { serverSecret: async () => SECRET } });
mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      rpc: async (name: string, args: unknown) => {
        calls.push({ name, args });
        if (name === 'trending_signals') return { data: signals, error: null };
        return saveError ? { data: null, error: saveError } : { data: (args as { entries: unknown[] }).entries.length, error: null };
      },
    }),
  },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: {
    catalog: {
      search: async (_query: string, options: { sort?: string; limit?: number }) => {
        searches.push(options);
        if (catalogDown) throw new Error('catalog down');
        return [{ id: 'fresh', title: 'Fresh', image_url: null, release_year: 2026, release_date: shiftDay(dayKey(new Date()), -3) }, { id: 'ancient', title: 'Ancient', release_date: '1998-01-01' }];
      },
    },
  },
});
mock.module('../../apps/web/src/lib/catalog-projection', { exports: { projectCatalogGames: async (found: unknown) => found } });
mock.method(console, 'error', () => undefined);

const route = import('../../apps/web/src/app/api/explore/trending/route');
const refresh = async (authorization?: string) =>
  (await route).POST(new Request('https://clube.test/api/explore/trending', { method: 'POST', headers: authorization ? { authorization } : {} }));
const saved = () => (calls.find(({ name }) => name === 'save_trending_games')?.args as { entries: unknown[] } | undefined)?.entries;

beforeEach(() => {
  calls = [];
  searches = [];
  saveError = null;
  catalogDown = false;
});

test('refuses anyone without the cron secret and touches nothing', async () => {
  for (const authorization of [undefined, 'Bearer errado', SECRET]) assert.equal((await refresh(authorization)).status, 401);
  assert.deepEqual(calls, []);
});

test('saves the community trends first, then a pair of players and fresh releases, never one person alone or an old game', async () => {
  const response = await refresh(`Bearer ${SECRET}`);
  assert.deepEqual([response.status, await response.json()], [200, { saved: 3 }]);
  assert.deepEqual(searches, [{ sort: 'recent', limit: 40 }]);
  assert.deepEqual(saved(), [{ game_id: 'hot', people: 4 }, { game_id: 'pair', people: null }, { game_id: 'fresh', people: null }]);
});

test('a catalog outage still saves the community list; a refused save answers 500', async () => {
  catalogDown = true;
  assert.equal((await refresh(`Bearer ${SECRET}`)).status, 200);
  assert.deepEqual(saved(), [{ game_id: 'hot', people: 4 }, { game_id: 'pair', people: null }]);
  saveError = { code: '42501', message: 'permission denied' };
  assert.equal((await refresh(`Bearer ${SECRET}`)).status, 500);
});

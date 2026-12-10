import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const SECRET = 'segredo-do-cron';
const signals = [
  { game_id: 'warm', score: '4', people: 3 },
  { game_id: 'hot', score: '9', people: 4 },
];
let calls: Array<{ name: string; args: unknown }> = [];
let saveError: unknown = null;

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
mock.method(console, 'error', () => undefined);

const route = import('../../apps/web/src/app/api/explore/trending/route');
const refresh = async (authorization?: string) =>
  (await route).POST(new Request('https://clube.test/api/explore/trending', { method: 'POST', headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  calls = [];
  saveError = null;
});

test('refuses anyone without the cron secret and touches nothing', async () => {
  for (const authorization of [undefined, 'Bearer errado', SECRET]) assert.equal((await refresh(authorization)).status, 401);
  assert.deepEqual(calls, []);
});

test('saves the community games by score with their head count, and nothing from the catalog', async () => {
  const response = await refresh(`Bearer ${SECRET}`);
  assert.deepEqual([response.status, await response.json()], [200, { saved: 2 }]);
  assert.deepEqual(calls.map(({ name }) => name), ['trending_signals', 'save_trending_games']);
  assert.deepEqual(calls[1].args, { entries: [{ game_id: 'hot', people: 4 }, { game_id: 'warm', people: 3 }] });
});

test('a refused save answers 500', async () => {
  saveError = { code: '42501', message: 'permission denied' };
  assert.equal((await refresh(`Bearer ${SECRET}`)).status, 500);
});

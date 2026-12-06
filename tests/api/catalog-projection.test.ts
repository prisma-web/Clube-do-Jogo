import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { CatalogGame } from '@clube/catalog-contracts';

type Reply = { data: unknown; error: { code: string } | null };
let reply: (id: string) => Reply;
let running = 0;
let peak = 0;

mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      rpc: async (_name: string, { payload }: { payload: { id: string } }) => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise(resolve => setTimeout(resolve, payload.id.endsWith('0') ? 12 : 2));
        running -= 1;
        return reply(payload.id);
      },
    }),
  },
});

const projection = import('../../apps/web/src/lib/catalog-projection');
const games = Array.from({ length: 24 }, (_, index) => ({ id: `game-${index}` })) as CatalogGame[];

beforeEach(() => {
  running = 0;
  peak = 0;
  reply = id => ({ data: { id }, error: null });
});

test('games are projected several at a time and keep the catalog order', async () => {
  const { projectCatalogGames } = await projection;
  const result = await projectCatalogGames(games);
  assert.deepEqual(result.map(game => game.id), games.map(game => game.id));
  assert.equal(peak, 8);
});

test('a game waiting for its mapping is left out and the others stay', async () => {
  const { projectCatalogGames } = await projection;
  reply = id => (id === 'game-3' ? { data: null, error: { code: '23505' } } : { data: { id }, error: null });
  const result = await projectCatalogGames(games);
  assert.equal(result.length, 23);
  assert.ok(!result.some(game => game.id === 'game-3'));
});

test('any other database error fails the whole request', async () => {
  const { projectCatalogGames } = await projection;
  reply = id => (id === 'game-9' ? { data: null, error: { code: '57014' } } : { data: { id }, error: null });
  await assert.rejects(projectCatalogGames(games), /Catalog projection unavailable/);
});

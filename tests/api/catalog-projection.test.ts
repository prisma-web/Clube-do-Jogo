import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { CatalogGame } from '@clube/catalog-contracts';

type Reply = { data: unknown; error: { code: string } | null };
type Payload = { id: string };
const ABSENT = { data: null, error: { code: 'PGRST202' } };
let batch: (payloads: Payload[]) => Reply;
let single: (id: string) => Reply;
let calls: string[] = [];
let running = 0;
let peak = 0;

mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      rpc: async (name: string, args: { payloads?: Payload[]; payload?: Payload }) => {
        calls.push(name);
        if (name === 'project_catalog_games') return batch(args.payloads ?? []);
        running += 1;
        peak = Math.max(peak, running);
        await new Promise(resolve => setTimeout(resolve, args.payload?.id.endsWith('0') ? 12 : 2));
        running -= 1;
        return single(args.payload?.id ?? '');
      },
    }),
  },
});

const projection = import('../../apps/web/src/lib/catalog-projection');
const games = Array.from({ length: 24 }, (_, index) => ({ id: `game-${index}` })) as CatalogGame[];
const projectedAll = (payloads: Payload[]): Reply => ({
  data: [...payloads].reverse().map(({ id }) => ({ catalog_id: id, game: { id: `domain-${id}` } })),
  error: null,
});

beforeEach(() => {
  calls = [];
  running = 0;
  peak = 0;
  batch = projectedAll;
  single = id => ({ data: { id: `domain-${id}` }, error: null });
});

test('a whole results page is projected in one database call and keeps the catalog order', async () => {
  const { projectCatalogGames } = await projection;
  const result = await projectCatalogGames(games);
  assert.deepEqual(calls, ['project_catalog_games']);
  assert.deepEqual(result.map(game => game.id), games.map(game => `domain-${game.id}`));
});

test('an empty page makes no call', async () => {
  const { projectCatalogGames } = await projection;
  assert.deepEqual(await projectCatalogGames([]), []);
  assert.deepEqual(calls, []);
});

test('a game waiting for its mapping is left out and the others stay', async () => {
  const { projectCatalogGames } = await projection;
  batch = payloads => ({
    data: payloads.map(({ id }) => ({ catalog_id: id, game: id === 'game-3' ? null : { id: `domain-${id}` } })),
    error: null,
  });
  const result = await projectCatalogGames(games);
  assert.equal(result.length, 23);
  assert.ok(!result.some(game => game.id === 'domain-game-3'));
});

test('any other database error fails the whole request', async () => {
  const { projectCatalogGames } = await projection;
  batch = () => ({ data: null, error: { code: '57014' } });
  await assert.rejects(projectCatalogGames(games), /Catalog projection unavailable/);
  assert.deepEqual(calls, ['project_catalog_games']);
});

test('before the batch function exists, games are projected several at a time', async () => {
  const { projectCatalogGames } = await projection;
  batch = () => ABSENT;
  single = id => (id === 'game-3' ? { data: null, error: { code: '23505' } } : { data: { id: `domain-${id}` }, error: null });
  const result = await projectCatalogGames(games);
  assert.equal(calls.filter(name => name === 'project_catalog_game').length, 24);
  assert.equal(peak, 8);
  assert.deepEqual(result.map(game => game.id), games.filter(game => game.id !== 'game-3').map(game => `domain-${game.id}`));
});

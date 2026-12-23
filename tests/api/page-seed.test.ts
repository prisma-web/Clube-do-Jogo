import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { everyoneSections } from '@clube-do-jogo/domain';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.clube.test';

const env = process.env as Record<string, string | undefined>;
const game = (id: string) => ({ id, title: id, image_url: null, release_year: 2020, created_by: 'someone' });
const COMMUNITY = {
  posts: [{ slug: 'novidade' }],
  reviews: [{ id: 'review', user: { name: 'Pessoa' } }],
  lists: Array.from({ length: 4 }, (_, n) => ({ id: `list${n}`, user: { name: 'Pessoa' } })),
  people: Array.from({ length: 4 }, (_, n) => ({ id: `person${n}`, name: 'Pessoa' })),
  trending: Array.from({ length: 4 }, (_, n) => ({ game: { id: `trend${n}`, title: `trend${n}`, image_url: null, release_year: 2020 }, people: 3 })),
};
let catalogDown = false;
let downSort: string | null = null;

const visitor = {
  rpc: async () => ({ data: COMMUNITY, error: null }),
  from: () => {
    const query = { select: () => query, in: () => query, is: () => query, then: (resolve: (value: unknown) => void) => resolve({ data: [], error: null }) };
    return query;
  },
};
mock.module('next/cache', { exports: { unstable_cache: (read: () => Promise<unknown>) => read } });
mock.module('../../apps/web/src/lib/supabase/server', {
  exports: {
    createClient: async () => assert.fail('the page HTML is shared, so it never reads with a session'),
    createVisitorClient: () => visitor,
    getRequestClaims: async () => assert.fail('the page HTML is shared, so it never asks who is reading'),
  },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: {
    catalog: {
      search: async (_query: string, { sort, limit }: { sort?: string; limit?: number }) => {
        if (catalogDown || sort === downSort) throw new Error('catalog down');
        const announced = sort === 'announced' ? { announced_at: '2026-12-18', announced_source: 'wikidata-p6949' } : {};
        return Array.from({ length: limit ?? 24 }, (_, n) => ({ ...game(`${sort}${n}`), ...announced }));
      },
    },
  },
});
mock.module('../../apps/web/src/lib/catalog-projection', {
  exports: {
    projectCatalogGames: async (found: unknown) => found,
    projectCatalogEntries: async (found: unknown[]) => found.map((source) => ({ source, game: source })),
  },
});
mock.method(console, 'error', () => undefined);

const seeds = import('../../apps/web/src/lib/page-seed');
const nodeEnv = env.NODE_ENV;

beforeEach(() => {
  catalogDown = false;
  downSort = null;
});
afterEach(() => {
  env.NODE_ENV = nodeEnv;
  delete env.NEXT_PHASE;
  mock.timers.reset();
});

test('the HTML of Início carries games and nothing a person wrote', async () => {
  const seed = await (await seeds).readHomeSeed();
  assert.ok(seed);
  assert.equal(seed.recent.length, 12);
  assert.equal(seed.upcoming.length, 12);
  assert.equal(seed.trending.length, 4);
  assert.deepEqual([seed.reviews, seed.lists, seed.people], [[], [], []]);
  assert.doesNotMatch(JSON.stringify(seed), /Pessoa|created_by/);
});

test('the HTML of Buscar carries the first page of the catalog, with public columns only', async () => {
  const seed = await (await seeds).readCatalogSeed();
  assert.equal(seed?.length, 24);
  assert.equal(seed?.[0].id, 'recent0');
  assert.doesNotMatch(JSON.stringify(seed), /created_by/);
});

test('without the catalog the build still finishes, and a running site keeps the last good page', async () => {
  catalogDown = true;
  const { readHomeSeed, readCatalogSeed } = await seeds;
  env.NODE_ENV = 'production';
  env.NEXT_PHASE = 'phase-production-build';
  assert.deepEqual([await readHomeSeed(), await readCatalogSeed()], [null, null]);
  delete env.NEXT_PHASE;
  await assert.rejects(readHomeSeed(), /a página anterior continua no ar/);
  await assert.rejects(readCatalogSeed(), /a página anterior continua no ar/);
});

test('a running site never replaces the page with one that lost a shelf of games', async () => {
  env.NODE_ENV = 'production';
  for (const sort of ['recent', 'anticipated']) {
    downSort = sort;
    await assert.rejects((await seeds).readHomeSeed(), /a página anterior continua no ar/, sort);
  }
});

test('HTML made one day and opened the next reads the same, so React keeps it', async () => {
  const seed = await (await seeds).readHomeSeed();
  assert.ok(seed);
  assert.equal(seed.announced.length > 0, true);
  const readOn = (day: string) => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['Date'], now: new Date(`${day}T15:00:00Z`) });
    return everyoneSections(seed, false);
  };
  assert.deepEqual(readOn('2026-12-19'), readOn('2026-12-20'));
});

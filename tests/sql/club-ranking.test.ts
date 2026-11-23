// club_ranking (supabase/migrations/20261126090000_club_ranking.sql) returns the same ranking
// as the previous multi-query path of apps/web/src/lib/data.ts.
//
// Runs against the local stack with the review data (read-only):
//   npm run db:local && node infra/app-db/seed-review-data.mjs
//   npx tsx --test tests/sql/club-ranking.test.ts
//
// For every seeded viewer (owner, admin, members, a former member, a banned person) and every
// cycle of the three seeded clubs (closed months, the open month and a month without data) it
// signs in through GoTrue, reads the ranking through PostgREST with the web's club-scoped
// client both ways, and compares item by item. Order inside a list of people is not part of
// the contract (the table path never ordered it), so those lists are compared sorted by id; the
// game is compared on the card columns the RPC returns.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { scopedFetch } from '@clube-do-jogo/data/club-scope';
import { localEnvironment } from '../../infra/local-supabase/environment.mjs';
import { fetchRankingFromRpc, fetchRankingFromTables } from '../../apps/web/src/lib/data';
import type { RankingItem } from '../../apps/web/src/lib/types';

const db = new pg.Client({ connectionString: process.env.LOCAL_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54382/postgres' });
const VIEWERS = [
  ['catalogo@local.test', 'Catalogo-local-2026!'],
  ['ana@local.test', 'Clube-local-2026!'],
  ['bruno@local.test', 'Clube-local-2026!'],
  ['fabio@local.test', 'Clube-local-2026!'],
  ['gabi@local.test', 'Clube-local-2026!'],
] as const;
const CLUBS = ['catalogo-local', 'retro-local', 'indie-local'];
const CARD_COLUMNS = ['id', 'igdb_id', 'title', 'duration_hours', 'average_rating', 'release_year', 'image_url', 'genres', 'platforms', 'platform_ids'] as const;

let env: ReturnType<typeof localEnvironment>;
let seeded = false;
const clubs: Array<{ slug: string; id: string; active: string | null; months: string[] }> = [];

before(async () => {
  await db.connect();
  env = localEnvironment();
  for (const slug of CLUBS) {
    const club = (await db.query('SELECT id FROM clubs WHERE slug = $1', [slug])).rows[0];
    if (!club) return;
    const cycles = (await db.query('SELECT month, status FROM club_cycles WHERE club_id = $1 ORDER BY month', [club.id])).rows;
    clubs.push({
      slug,
      id: club.id,
      active: cycles.find(c => c.status === 'active')?.month || null,
      months: [...cycles.map(c => c.month), '2026-05'],
    });
  }
  seeded = clubs.length === CLUBS.length && clubs.every(c => c.months.length > 2)
    && (await db.query("SELECT 1 FROM auth.users WHERE email = 'bruno@local.test'")).rowCount === 1;
});
after(() => db.end());

function counting() {
  const calls: string[] = [];
  const counted: typeof fetch = (input, init) => {
    calls.push(new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).pathname);
    return fetch(input, init);
  };
  return { calls, counted };
}

async function signIn(email: string, password: string, clubId: string, baseFetch: typeof fetch): Promise<SupabaseClient> {
  const account = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await account.auth.signInWithPassword({ email, password });
  if (error) throw error;
  // Same shape as the web's createClient(clubId): club tables pinned to the club.
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
    accessToken: async () => data.session!.access_token,
    global: { fetch: scopedFetch(clubId, baseFetch) },
  });
}

const byId = <T extends { id: string }>(list: readonly T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
function normalize(items: RankingItem[]) {
  return items.map(item => ({
    ...item,
    game: Object.fromEntries([['description', ''], ...CARD_COLUMNS.map(key => [key, (item.game as unknown as Record<string, unknown>)[key] ?? null])]),
    choiceProfiles: { would_play: byId(item.choiceProfiles.would_play), would_not_play: byId(item.choiceProfiles.would_not_play) },
    voters: byId(item.voters),
    completedBy: byId(item.completedBy),
  }));
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

test('club_ranking returns what the multi-query path returned, for every viewer, club and month', async t => {
  if (!seeded) {
    t.skip('review data missing: run `node infra/app-db/seed-review-data.mjs` first');
    return;
  }
  const stats = { comparisons: 0, items: 0, live: 0, snapshot: 0, withReasons: 0, withCompletions: 0, mine: 0, empty: 0 };
  const requests = { rpc: [] as number[], tables: [] as number[] };
  for (const [email, password] of VIEWERS) {
    const viewer = (await db.query('SELECT id FROM auth.users WHERE email = $1', [email])).rows[0].id as string;
    for (const club of clubs) {
      const { calls, counted } = counting();
      const client = await signIn(email, password, club.id, counted);
      for (const month of club.months) {
        const historical = month !== club.active;
        calls.length = 0;
        const fromTables = await fetchRankingFromTables(client, month, viewer, historical, club.id);
        requests.tables.push(calls.length);
        calls.length = 0;
        const fromRpc = await fetchRankingFromRpc(client, month, viewer, club.id);
        requests.rpc.push(calls.length);
        assert.ok(fromRpc, 'club_ranking is deployed (npm run db:local)');
        assert.deepEqual(normalize(fromRpc), normalize(fromTables), `${email} · ${club.slug} · ${month}`);
        stats.comparisons += 1;
        stats.items += fromRpc.length;
        if (!fromRpc.length) stats.empty += 1;
        else if (historical) stats.snapshot += 1;
        else stats.live += 1;
        stats.withReasons += fromRpc.filter(i => i.choiceProfiles.would_not_play.some(p => p.reason)).length;
        stats.withCompletions += fromRpc.filter(i => i.completedCount > 0).length;
        stats.mine += fromRpc.filter(i => i.myChoice).length;
      }
    }
  }
  t.diagnostic(JSON.stringify(stats));
  t.diagnostic(`requests per ranking read: rpc ${Math.max(...requests.rpc)}, tables ${Math.min(...requests.tables)}-${Math.max(...requests.tables)}`);
  // The comparison must have exercised the interesting cases, not only empty lists.
  assert.ok(stats.live >= 6 && stats.snapshot >= 8 && stats.empty >= 5, JSON.stringify(stats));
  assert.ok(stats.withReasons > 5 && stats.withCompletions > 10 && stats.mine > 10, JSON.stringify(stats));
  assert.ok(requests.rpc.every(n => n === 1));
});

// Localhost has no network latency, so the request count barely shows. The second run adds
// 40 ms before each response (a typical browser-to-Supabase round trip) to show its effect.
test('latency of one ranking read, both paths (median of 15, open and closed month)', async t => {
  if (!seeded) {
    t.skip('review data missing');
    return;
  }
  const club = clubs.find(c => c.slug === 'catalogo-local')!;
  const viewer = (await db.query("SELECT id FROM auth.users WHERE email = 'catalogo@local.test'")).rows[0].id as string;
  const delayed: typeof fetch = async (input, init) => {
    await new Promise(done => setTimeout(done, 40));
    return fetch(input, init);
  };
  for (const [network, baseFetch] of [['localhost', fetch], ['+40 ms RTT', delayed]] as const) {
  const client = await signIn('catalogo@local.test', 'Catalogo-local-2026!', club.id, baseFetch);
  for (const [label, month] of [['open', club.active!], ['closed', club.months[club.months.length - 3]]] as const) {
    const samples = { rpc: [] as number[], tables: [] as number[] };
    for (let i = 0; i < 17; i++) {
      for (const side of i % 2 ? ['rpc', 'tables'] as const : ['tables', 'rpc'] as const) {
        const start = performance.now();
        if (side === 'rpc') await fetchRankingFromRpc(client, month, viewer, club.id);
        else await fetchRankingFromTables(client, month, viewer, month !== club.active, club.id);
        if (i >= 2) samples[side].push(performance.now() - start);
      }
    }
    t.diagnostic(`${network} · ${label} ${month}: tables ${median(samples.tables).toFixed(1)} ms, rpc ${median(samples.rpc).toFixed(1)} ms`);
  }
  }
});

// Signed-out catalog reads (supabase/migrations/20261130070000_anonymous_catalog_limits.sql): the
// per-address limit is callable by the service role only, refuses malformed keys and unknown
// buckets without writing, counts 60 a minute per key and 1200 a minute for every key together.
// The catalog itself stays readable by anon (catalog games, catalog columns) and club custom games
// do not (20261130060000_public_profiles.sql).
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/anonymous-catalog-limits.test.ts
// ANON_LIMITS_REAPPLY=1 re-applies the migration inside that transaction first (it is idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9601);
const db = connect();
const { as, asService, asRoot, attempt, call, rows, step } = helpers(db, w);
const CUSTOM = w.id(260);
const KEY = 'a'.repeat(32);
const OTHER = 'b'.repeat(32);

before(async () => {
  await setup(db, w);
  if (process.env.ANON_LIMITS_REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261130070000_anonymous_catalog_limits.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo do clube', $2)", [CUSTOM, w.CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
  await asRoot();
  await db.query('DELETE FROM anonymous_request_limits');
});
after(() => teardown(db));

const consume = (key: string | null, bucket = 'catalog') =>
  call<boolean>('public.consume_anonymous_request_limit($1, $2)', [key, bucket]);
const hits = async (key: string) =>
  (await rows<{ hits: number }>('SELECT hits FROM anonymous_request_limits WHERE client_key = $1', [key]))[0]?.hits ?? 0;

step('anon and authenticated can neither call the limiter nor read its table', async () => {
  for (const role of [null, 'A'] as const) {
    await as(role);
    const call = await attempt('SELECT public.consume_anonymous_request_limit($1, $2)', [KEY, 'catalog']);
    assert.equal(call.error?.code, '42501', `${role ?? 'anon'} must not execute the limiter`);
    const read = await attempt('SELECT count(*) FROM public.anonymous_request_limits');
    assert.equal(read.error?.code, '42501', `${role ?? 'anon'} must not read the table`);
  }
});

step('the service role counts per key, refuses malformed keys and unknown buckets without writing', async () => {
  await asService();
  assert.equal(await consume(KEY), true);
  assert.equal(await consume(KEY), true);
  for (const bad of [null, 'all', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(64), '1.2.3.4'])
    assert.equal(await consume(bad), false, `key ${bad} is refused`);
  assert.equal(await consume(KEY, 'checkout'), false);
  await asRoot();
  assert.equal(await hits(KEY), 2);
  assert.equal(await hits('all'), 2);
  assert.equal(Number((await rows('SELECT count(*) AS n FROM anonymous_request_limits'))[0].n), 2);
});

step('60 a minute per key; a refused key does not spend the shared quota; a new minute starts over', async () => {
  await asService();
  for (let n = 1; n <= 60; n++) assert.equal(await consume(KEY), true, `request ${n}`);
  assert.equal(await consume(KEY), false);
  assert.equal(await consume(KEY), false);
  assert.equal(await consume(OTHER), true, 'another address is counted on its own');
  await asRoot();
  assert.equal(await hits('all'), 61);
  await db.query("UPDATE anonymous_request_limits SET window_start = now() - interval '2 minutes' WHERE client_key = $1", [KEY]);
  await asService();
  assert.equal(await consume(KEY), true);
  await asRoot();
  assert.equal(await hits(KEY), 1);
});

step('1200 a minute for every signed-out caller together', async () => {
  await db.query("INSERT INTO anonymous_request_limits VALUES ('catalog', 'all', now(), 1199)");
  await asService();
  assert.equal(await consume(KEY), true);
  assert.equal(await consume(OTHER), false);
});

step('anon reads catalog games (catalog columns) and never a club custom game', async () => {
  await as(null);
  const catalog = await rows<{ id: string }>('SELECT id, title, custom_club_id FROM public.games WHERE id = ANY($1)', [[...w.GAMES, CUSTOM]]);
  assert.deepEqual(catalog.map((row) => row.id).sort(), [...w.GAMES].sort());
  const winner = await attempt('SELECT winner_month FROM public.games LIMIT 1');
  assert.equal(winner.error?.code, '42501');
  const star = await attempt('SELECT * FROM public.games LIMIT 1');
  assert.equal(star.error?.code, '42501', 'select * fails for anon: readers list the catalog columns');
});

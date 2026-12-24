import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';
import { connect, DB_URL, helpers, setup, tallyVotesInReplicaMode, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9701);
const db = connect();
const { as, asRoot, asService, attempt, rows, step } = helpers(db, w);
const run = promisify(execFile);
const MONTH = '2026-12';
const GAMES = [...w.GAMES, w.id(205), w.id(206)];
const MEMBERS: UserKey[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function legacy(file: string, name: string) {
  const source = readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8');
  const definition = source.match(new RegExp(String.raw`CREATE OR REPLACE FUNCTION public\.${name}\([\s\S]*?\n\$\$;`))?.[0];
  assert.ok(definition, `${name} in ${file}`);
  return definition.replace(`public.${name}(`, `public.legacy_${name}(`);
}

async function vote(user: UserKey, club: string, games: string[], choice = 'would_play') {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  for (const game of games)
    await db.query('INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, $4, $5)', [club, w.U[user], game, MONTH, choice]);
  await db.query('SET LOCAL session_replication_role = origin');
}

before(async () => {
  await setup(db, w);
  await tallyVotesInReplicaMode(db);
  await db.query("INSERT INTO games(id, title) VALUES ($1, 'Jogo extra 5'), ($2, 'Jogo extra 6')", GAMES.slice(4));
  await db.query(legacy('20261205200000_my_pending_votes.sql', 'my_pending_votes'));
  await db.query('GRANT EXECUTE ON FUNCTION public.legacy_my_pending_votes() TO authenticated');
  await db.query(legacy('20261125020000_club_scoped_push.sql', 'claim_vote_threshold_notifications'));
});
after(() => teardown(db));

async function pending(user: UserKey, fn: 'my_pending_votes' | 'legacy_my_pending_votes') {
  await as(user);
  return (await rows<{ value: unknown }>(`SELECT public.${fn}() AS value`))[0].value as Array<Record<string, unknown>>;
}

async function samePending(label: string) {
  const seen: Partial<Record<UserKey, Array<Record<string, unknown>>>> = {};
  for (const user of MEMBERS) {
    const now = await pending(user, 'my_pending_votes');
    assert.deepEqual(now, await pending(user, 'legacy_my_pending_votes'), `${label}: ${user}`);
    seen[user] = now;
  }
  await asRoot();
  return seen;
}

const counts = (list: Array<Record<string, unknown>> | undefined) => (list ?? []).map(c => `${c.club_name}:${c.pending}/${c.total}`);

step('my_pending_votes matches the per-club ranking count in open, secret and revealed voting', async () => {
  assert.deepEqual(counts((await samePending('no votes')).D), []);
  await vote('A', w.CLUB, GAMES.slice(0, 3));
  await vote('B', w.CLUB, GAMES.slice(0, 1), 'neutral');
  await vote('C', w.CLUB, GAMES.slice(3, 4), 'would_not_play');
  await vote('H', w.OTHER_CLUB, GAMES.slice(0, 1));
  const open = await samePending('open voting');
  assert.deepEqual(open.D, [{ club_id: w.CLUB, club_name: 'Clube Fase 2', club_slug: `fase2-${w.CLUB.slice(19, 23)}`, vote_month: MONTH, pending: 4, total: 4 }]);
  assert.deepEqual([counts(open.A), counts(open.B), counts(open.C), counts(open.H)],
    [['Clube Fase 2:1/4'], ['Clube Fase 2:3/4'], ['Clube Fase 2:3/4'], []]);
  assert.deepEqual([counts(open.E), counts(open.G)], [[], []], 'banned and departed members have nothing pending');

  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [w.CLUB]);
  const hidden = await samePending('secret voting');
  assert.deepEqual([counts(hidden.A), counts(hidden.D)], [['Clube Fase 2:1/4'], ['Clube Fase 2:4/4']], 'the secret ballot still counts every game');

  await db.query('UPDATE club_settings SET votes_revealed_cycle = $2 WHERE club_id = $1', [w.CLUB, w.CYCLE]);
  assert.deepEqual(counts((await samePending('revealed')).D), [], 'a revealed vote asks for nothing');
});

step('my_pending_votes lists every club with something pending, by club name', async () => {
  await db.query("INSERT INTO club_memberships(club_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')", [w.OTHER_CLUB, w.U.A]);
  await vote('H', w.OTHER_CLUB, GAMES.slice(0, 3));
  await vote('B', w.CLUB, GAMES.slice(0, 4));
  await vote('A', w.CLUB, GAMES.slice(0, 1));
  const both = await samePending('two clubs');
  assert.deepEqual(counts(both.A), ['Clube Fase 2:3/4', 'Outro Clube:3/3']);
  await db.query('UPDATE clubs SET archived_at = now() WHERE id = $1', [w.OTHER_CLUB]);
  assert.deepEqual(counts((await samePending('archived club')).A), ['Clube Fase 2:3/4']);
});

type ClaimRow = { recipient_user_id: string; notification_sequence: number };

async function claimRun(fn: string) {
  const claim = async (source: string | null, month = MONTH) => {
    const result = await attempt<ClaimRow>(`SELECT * FROM public.${fn}($1, $2, $3) ORDER BY 1`, [w.CLUB, month, source]);
    return result.error ? result.error.message : result.rows.map(r => `${MEMBERS.find(k => w.U[k] === r.recipient_user_id)}#${r.notification_sequence}`);
  };
  const transcript: unknown[] = [];
  transcript.push(await claim(w.U.A, '2026-13'));
  transcript.push(await claim(w.U.A));
  await vote('A', w.CLUB, GAMES);
  await vote('B', w.CLUB, GAMES.slice(0, 3));
  await vote('C', w.CLUB, GAMES.slice(0, 4), 'would_not_play');
  transcript.push(await claim(w.U.A));
  transcript.push(await claim(w.U.A));
  await db.query('UPDATE vote_threshold_notification_states SET notification_open = false WHERE user_id = $1', [w.U.B]);
  await vote('D', w.CLUB, GAMES.slice(0, 4));
  transcript.push(await claim(w.U.C));
  transcript.push(await claim(null));
  transcript.push(await rows(`SELECT user_id, notification_open, notification_sequence, opened_at FROM vote_threshold_notification_states
    WHERE club_id = $1 ORDER BY user_id`, [w.CLUB]));
  return transcript;
}

step('claim_vote_threshold_notifications picks the same members and sequences as the per-member scan', async () => {
  await asRoot();
  await db.query('SAVEPOINT legacy');
  const before = await claimRun('legacy_claim_vote_threshold_notifications');
  await db.query('ROLLBACK TO SAVEPOINT legacy');
  const now = await claimRun('claim_vote_threshold_notifications');
  assert.deepEqual(now, before);
  assert.deepEqual(now.slice(0, 6), ['invalid vote month', [], ['B#1', 'D#1'], [], ['B#2'], []]);
});

step('vote events count in eight shards and leave the per-day table and its key alone', async () => {
  await asRoot();
  const today = "(now() AT TIME ZONE 'UTC')::date";
  const legacyCount = `INSERT INTO product_daily_metrics(day, event, count) VALUES (${today}, 'vote_cast', 1)
    ON CONFLICT (day, event) DO UPDATE SET count = product_daily_metrics.count + 1`;
  const sharded = async () => Number((await rows(`SELECT coalesce(sum(count), 0) AS n FROM product_daily_metric_shards WHERE event = 'vote_cast' AND day = ${today}`))[0].n);
  const daily = async () => Number((await rows(`SELECT coalesce(sum(count), 0) AS n FROM product_daily_metrics WHERE event = 'vote_cast' AND day = ${today}`))[0].n);
  assert.deepEqual(await rows("SELECT pg_get_constraintdef(oid) AS key FROM pg_constraint WHERE conrelid = 'public.product_daily_metrics'::regclass AND contype = 'p'"),
    [{ key: 'PRIMARY KEY (day, event)' }]);
  await db.query(legacyCount);
  const [start, dailyStart] = [await sharded(), await daily()];
  for (const [n, user] of (['A', 'B', 'C', 'D'] as const).entries()) {
    await as(user);
    for (const game of GAMES.slice(n, n + 2)) await db.query('INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, $4, $5)', [w.CLUB, w.U[user], game, MONTH, 'would_play']);
  }
  await asRoot();
  await db.query(legacyCount);
  assert.deepEqual([await sharded(), await daily()], [start + 8, dailyStart + 1], 'votes count in the shards, the legacy upsert still lands');
  const shards = await rows(`SELECT DISTINCT shard FROM product_daily_metric_shards WHERE event = 'vote_cast' AND day = ${today}`);
  assert.ok(shards.length > 1 && shards.every(r => r.shard >= 0 && r.shard < 8), 'concurrent votes land on different rows');
  for (const role of ['anon', 'authenticated'] as const) {
    await db.query(`SET LOCAL ROLE ${role}`);
    assert.match((await attempt('SELECT 1 FROM product_daily_metric_shards')).error?.message ?? '', /permission denied/, role);
    await asRoot();
  }
  await asService();
  assert.equal((await rows('SELECT 1 FROM product_daily_metric_shards')).length, shards.length);
  for (const write of [
    `INSERT INTO product_daily_metric_shards(day, event, shard, count) VALUES (${today}, 'vote_cast', 0, 1)`,
    `UPDATE product_daily_metric_shards SET count = count + 1 WHERE event = 'vote_cast'`,
    `DELETE FROM product_daily_metric_shards WHERE event = 'vote_cast'`,
  ]) {
    assert.match((await attempt(write)).error?.message ?? '', /permission denied/, write);
  }
  await asRoot();
  const perms = (await rows<{ sel: boolean; ins: boolean; upd: boolean; del: boolean }>(`SELECT
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'SELECT') AS sel,
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'INSERT') AS ins,
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'UPDATE') AS upd,
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'DELETE') AS del`))[0];
  assert.deepEqual(perms, { sel: true, ins: false, upd: false, del: false });
});

step('service_role loses write privileges on product_daily_metric_shards even under Supabase default privileges', async () => {
  await asRoot();
  const migration = readFileSync(new URL('../../supabase/migrations/20261213120000_nano_relief_sql.sql', import.meta.url), 'utf8');
  const grantBlock = migration.match(/CREATE TABLE IF NOT EXISTS public\.product_daily_metric_shards[\s\S]*?GRANT SELECT ON public\.product_daily_metric_shards TO service_role;/)?.[0];
  assert.ok(grantBlock, 'shard table DDL block');
  await db.query('DROP TABLE public.product_daily_metric_shards');
  await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role');
  await db.query(grantBlock);
  const perms = (await rows<{ sel: boolean; ins: boolean; upd: boolean; del: boolean }>(`SELECT
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'SELECT') AS sel,
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'INSERT') AS ins,
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'UPDATE') AS upd,
    has_table_privilege('service_role', 'public.product_daily_metric_shards', 'DELETE') AS del`))[0];
  assert.deepEqual(perms, { sel: true, ins: false, upd: false, del: false });
  await asService();
  assert.match((await attempt("INSERT INTO product_daily_metric_shards(day, event, shard, count) VALUES (current_date, 'vote_cast', 0, 1)")).error?.message ?? '', /permission denied/);
});

step('my_pending_votes returns an empty list with no signed-in member, service role included', async () => {
  await vote('A', w.CLUB, GAMES.slice(0, 1));
  await asService();
  assert.deepEqual((await rows('SELECT public.my_pending_votes() AS value'))[0].value, []);
  await as(null);
  await db.query('SET LOCAL ROLE authenticated');
  assert.deepEqual((await rows('SELECT public.my_pending_votes() AS value'))[0].value, []);
});

async function runMetricsWorker(url: string) {
  const { stdout } = await run(process.execPath, ['--experimental-strip-types', 'apps/operations-worker/src/metrics.ts'],
    { env: { ...process.env, APP_DATABASE_URL: url } });
  const report = stdout.trim().split('\n').map(line => JSON.parse(line)).find(line => line.event === 'product_aggregate_metrics');
  return (report.metrics as Array<{ event: string; count: string }>).map(m => `${m.event}:${m.count}`);
}

test('the metrics worker sums the per-day and sharded counts, and reads the per-day table alone before the shards exist', async () => {
  const admin = connect();
  await admin.connect();
  const name = `metrics_worker_${process.pid}`;
  const url = new URL(DB_URL);
  url.pathname = `/${name}`;
  await admin.query(`CREATE DATABASE ${name}`);
  const scratch = new pg.Client({ connectionString: url.toString() });
  try {
    await scratch.connect();
    await scratch.query(`CREATE TABLE billing_manual_reviews(status text);
      CREATE TABLE product_daily_metrics(day date, event text, count bigint, PRIMARY KEY (day, event));
      INSERT INTO product_daily_metrics VALUES (current_date - 1, 'vote_cast', 4), (current_date, 'vote_cast', 2), (current_date, 'club_created', 1);`);
    assert.deepEqual(await runMetricsWorker(url.toString()), ['vote_cast:4', 'club_created:1', 'vote_cast:2']);
    await scratch.query(`CREATE TABLE product_daily_metric_shards(day date, event text, shard smallint, count bigint, PRIMARY KEY (day, event, shard));
      INSERT INTO product_daily_metric_shards VALUES (current_date, 'vote_cast', 0, 3), (current_date, 'vote_cast', 5, 1), (current_date, 'account_created', 2, 7);`);
    assert.deepEqual(await runMetricsWorker(url.toString()), ['vote_cast:4', 'account_created:7', 'club_created:1', 'vote_cast:6']);
  } finally {
    await scratch.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  }
});

step('no public policy calls auth.uid() or auth.role() per row, and the meeting side tables leave realtime', async () => {
  await asRoot();
  assert.deepEqual(await rows(`SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public' AND concat(qual, with_check) ~ '(?<!SELECT )auth\\.(uid|role)\\(\\)'`), []);
  const published = (await rows("SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename LIKE 'club_meeting%'")).map(r => r.tablename);
  assert.deepEqual(published, ['club_meetings']);
  await as('A');
  assert.equal((await attempt('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.A, GAMES[5]])).error, null);
  assert.match((await attempt('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.B, GAMES[5]])).error?.message ?? '', /row-level security/);
  assert.equal((await rows('SELECT 1 FROM games WHERE id = $1', [GAMES[5]])).length, 1);
});

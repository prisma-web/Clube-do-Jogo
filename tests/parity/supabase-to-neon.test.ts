import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { issuer, session, URLS } from './neon-session';

const id = (n: number) => `00000000-0000-4000-b0b0-${String(n).padStart(12, '0')}`;
const PEOPLE = [
  { id: id(1), email: '  Ana.Legacy@Example.com ', name: 'Ana' },
  { id: id(2), email: 'bia@gmail.com', name: 'Bia' },
  { id: id(3), email: 'caio@outlook.com', name: 'Caio' },
  { id: id(4), email: 'duda@gmail.com', name: 'Duda' },
];
const DELETED = { id: id(5), email: 'gone@gmail.com' };
const ANONYMOUS = { id: id(6), email: null };
const NO_EMAIL = { id: id(7), email: null };
const GAMES = [id(201), id(202), id(203)];
const SCRIPT = 'scripts/migration/supabase-to-neon.mjs';
const SECRET_EMAILS = ['ana.legacy@example.com', 'bia@gmail.com', 'caio@outlook.com', 'duda@gmail.com', 'caio.google@gmail.com'];

const source = new pg.Client({ connectionString: URLS.source });
const target = new pg.Client({ connectionString: URLS.copy });

function migrate(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH ?? '', SOURCE_DATABASE_URL: URLS.source, TARGET_DATABASE_URL: URLS.copy, ...env },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function populateSource() {
  const as = async (who: (typeof PEOPLE)[number] | null, sessionId?: string) => {
    await source.query('RESET ROLE');
    await source.query('DELETE FROM request_limits');
    await source.query("SELECT set_config('request.jwt.claims', $1, true)", [
      who ? JSON.stringify({ sub: who.id, role: 'authenticated', session_id: sessionId, aal: 'aal1', email: who.email.trim().toLowerCase() }) : '',
    ]);
    if (who) await source.query('SET LOCAL ROLE authenticated');
  };
  await source.query('BEGIN');
  const sessions = new Map<string, string>();
  for (const [n, who] of PEOPLE.entries()) {
    await source.query(`INSERT INTO auth.users(id, email, raw_user_meta_data, created_at, aud, role)
      VALUES ($1, $2, $3, now() - make_interval(days => $4), 'authenticated', 'authenticated')`,
    [who.id, who.email, JSON.stringify({ full_name: who.name }), 90 - n]);
    sessions.set(who.id, randomUUID());
    await source.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1, $2)', [sessions.get(who.id), who.id]);
  }
  await source.query("INSERT INTO auth.users(id, email, deleted_at) VALUES ($1, $2, now())", [DELETED.id, DELETED.email]);
  await source.query('INSERT INTO auth.users(id, email, is_anonymous) VALUES ($1, $2, true)', [ANONYMOUS.id, ANONYMOUS.email]);
  await source.query('INSERT INTO auth.users(id, email) VALUES ($1, $2)', [NO_EMAIL.id, NO_EMAIL.email]);
  for (const [n, game] of GAMES.entries()) await source.query('INSERT INTO games(id, title, duration_hours) VALUES ($1, $2, 12.5)', [game, `Jogo migrado ${n}`]);
  await source.query('CREATE SEQUENCE private.parity_counter');
  await source.query("SELECT nextval('private.parity_counter') FROM generate_series(1, 41)");

  const [ana, bia, caio, duda] = PEOPLE;
  await as(ana, sessions.get(ana.id));
  const club = (await source.query("SELECT (create_club('Clube Migrado', 'clube-migrado')).id AS id")).rows[0].id as string;
  const invite = (await source.query('SELECT create_club_invite($1) AS v', [club])).rows[0].v as { code: string | null; token: string };
  for (const who of [bia, caio, duda]) {
    await as(who, sessions.get(who.id));
    await source.query('SELECT redeem_club_invite($1)', [invite.code ?? invite.token]);
  }
  await as(null);
  await source.query(`INSERT INTO club_cycles(id, club_id, month, game_id, status, started_at, ends_at)
    VALUES ($1, $2, '2026-11', $3, 'active', now() - interval '10 days', now() + interval '20 days')`, [id(401), club, GAMES[0]]);
  for (const [who, game, choice] of [[bia, GAMES[1], 'would_play'], [caio, GAMES[1], 'would_play'], [duda, GAMES[2], 'would_not_play']] as const) {
    await as(who, sessions.get(who.id));
    await source.query('SELECT cast_vote($1, $2, $3, $4)', [club, '2026-12', game, choice]);
    await source.query('SELECT save_registro($1, $2, $3)', [game, JSON.stringify({ id: randomUUID(), status_after: 'playing', started_on: '2026-12-01', started_precision: 'day', visibility: 'public', rating: 8 }), null]);
    await source.query('INSERT INTO favorite_games(user_id, game_id, hidden) VALUES (auth.uid(), $1, false)', [game]);
  }
  await as(ana, sessions.get(ana.id));
  const meeting = (await source.query("SELECT (create_club_meeting($1, 'Encontro', 'online', NULL, now() + interval '3 days')) ->> 'id' AS id", [club])).rows[0].id;
  await source.query("SELECT post_thread_message('meeting', $1, 'Oi, gente')", [meeting]);
  await as(null);
  const reward = (await source.query('SELECT id FROM club_rewards ORDER BY id LIMIT 1')).rows[0].id;
  await source.query('INSERT INTO user_reward_grants(user_id, reward_id) VALUES ($1, $2)', [bia.id, reward]);
  await source.query("UPDATE profiles SET bio = 'Olá ''aspas'' e \\\\barras', avatar_crop = '{\"x\": 10.5, \"y\": 20, \"zoom\": 1.25}' WHERE id = $1", [ana.id]);
  await source.query('COMMIT');
  return { club };
}

const counts = async (db: pg.Client, tables: string[]) => {
  const out: Record<string, number> = {};
  for (const table of tables) out[table] = Number((await db.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n);
  return out;
};

let club = '';

before(async () => {
  await Promise.all([source.connect(), target.connect()]);
  await target.query('CREATE SEQUENCE IF NOT EXISTS private.parity_counter');
  ({ club } = await populateSource());
});

after(async () => {
  await Promise.all([source.end(), target.end()]);
});

test('dry run plans the copy, reads the source in one snapshot and never prints an email', async () => {
  const run = migrate([]);
  assert.equal(run.status, 0, run.stderr);
  const summary = JSON.parse(run.stdout);
  assert.equal(summary.mode, 'dry-run');
  assert.ok(summary.tables >= 70);
  assert.deepEqual(summary.skipped, ['private.explore_cache', 'public.anonymous_request_limits', 'public.request_limits']);
  assert.ok(summary.nonEmptyTarget.includes('public.theme_catalog'), 'a freshly provisioned target carries migration reference rows');
  for (const email of SECRET_EMAILS) assert.ok(!run.stdout.includes(email) && !run.stderr.includes(email));
});

test('execute refuses a non-empty target without --truncate-target and leaves it untouched', async () => {
  const before = await counts(target, ['public.profiles', 'public.theme_catalog']);
  const run = migrate(['--execute']);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /already hold rows/);
  assert.deepEqual(await counts(target, ['public.profiles', 'public.theme_catalog']), before);
});

test('the guards refuse Supabase-shaped targets, a target equal to the source and a Supabase host', async () => {
  const same = migrate(['--execute', '--truncate-target'], { TARGET_DATABASE_URL: URLS.source });
  assert.equal(same.status, 2);
  assert.match(same.stderr, /same database/);
  const reversed = migrate(['--execute', '--truncate-target'], { SOURCE_DATABASE_URL: URLS.copy, TARGET_DATABASE_URL: URLS.source });
  assert.equal(reversed.status, 2);
  assert.match(reversed.stderr, /not prepared|looks like Supabase/);
  const hosted = migrate(['--execute', '--truncate-target'], { TARGET_DATABASE_URL: 'postgresql://postgres:x@db.abcdefgh.supabase.co:5432/postgres' });
  assert.equal(hosted.status, 2);
  assert.match(hosted.stderr, /looks like Supabase/);
  const pooled = migrate([], { TARGET_DATABASE_URL: 'postgresql://postgres.abc:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres' });
  assert.equal(pooled.status, 2);
  assert.match(pooled.stderr, /looks like Supabase/);
  const sourceProfiles = Number((await source.query('SELECT count(*) AS n FROM profiles')).rows[0].n);
  assert.equal(sourceProfiles, PEOPLE.length + 3);
});

test('execute copies every table 1:1 with checksums, keeps sequences and exports D1 identities', async () => {
  const sql = join(URLS.work, 'identities.sql');
  const json = join(URLS.work, 'identities.json');
  const report = join(URLS.work, 'report.json');
  const map = join(URLS.work, 'email-map.json');
  writeFileSync(map, JSON.stringify({ [PEOPLE[2].id]: 'Caio.Google@gmail.com' }));
  const run = migrate(['--execute', '--truncate-target', '--identities-out', sql, '--email-map', map, '--report', report]);
  assert.equal(run.status, 0, run.stderr);
  for (const email of SECRET_EMAILS) assert.ok(!run.stdout.includes(email), 'stdout carries no email');
  const result = JSON.parse(readFileSync(report, 'utf8'));
  assert.equal(result.committed, true);
  assert.ok(result.elapsedMs < 60_000, `${result.elapsedMs} ms`);
  assert.deepEqual(result.identities, { exported: 4, overridden: 1, withoutEmail: [NO_EMAIL.id] });
  assert.equal(result.sequences, 1);

  const tables = Object.keys(result.sourceRows);
  assert.deepEqual(await counts(target, tables), await counts(source, tables));
  assert.ok(result.sourceRows['public.votes'] >= 3 && result.sourceRows['public.game_logs'] >= 3 && result.sourceRows['public.club_messages'] >= 1);
  for (const table of ['public.profiles', 'public.clubs', 'public.club_memberships', 'public.club_cycles', 'public.votes', 'public.game_logs',
    'public.game_statuses', 'public.favorite_games', 'public.club_messages', 'public.club_meetings', 'public.goty_events', 'public.user_reward_grants',
    'private.club_vote_tallies']) {
    const checksum = `SELECT md5(string_agg(md5((to_jsonb(t) - 'deleted_at')::text), '' ORDER BY md5((to_jsonb(t) - 'deleted_at')::text))) AS sum FROM ${table} t`;
    const [a, b] = await Promise.all([source.query(checksum), target.query(checksum)]);
    assert.equal(b.rows[0].sum, a.rows[0].sum, table);
  }
  assert.equal((await target.query("SELECT last_value::int AS v FROM private.parity_counter")).rows[0].v, 41);
  assert.equal((await target.query("SELECT nextval('private.parity_counter')::int AS v")).rows[0].v, 42);
  assert.equal((await target.query("SELECT to_regclass('auth.users') AS t")).rows[0].t, null);

  const d1 = new DatabaseSync(':memory:');
  d1.exec('PRAGMA foreign_keys = ON');
  const migrations = new URL('../../apps/cf-api/migrations/ops/', import.meta.url);
  for (const file of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) d1.exec(readFileSync(new URL(file, migrations), 'utf8'));
  d1.exec(readFileSync(sql, 'utf8'));
  d1.exec(readFileSync(sql, 'utf8'));
  const identities = d1.prepare('SELECT user_id, google_sub, email_norm, display_name, legacy_link_allowed, linked_at FROM auth_identities ORDER BY created_at').all();
  assert.deepEqual(identities.map((row) => ({ ...row })), [
    { user_id: PEOPLE[0].id, google_sub: null, email_norm: 'ana.legacy@example.com', display_name: 'Ana', legacy_link_allowed: 1, linked_at: null },
    { user_id: PEOPLE[1].id, google_sub: null, email_norm: 'bia@gmail.com', display_name: 'Bia', legacy_link_allowed: 1, linked_at: null },
    { user_id: PEOPLE[2].id, google_sub: null, email_norm: 'caio.google@gmail.com', display_name: 'Caio', legacy_link_allowed: 1, linked_at: null },
    { user_id: PEOPLE[3].id, google_sub: null, email_norm: 'duda@gmail.com', display_name: 'Duda', legacy_link_allowed: 1, linked_at: null },
  ]);

  const jsonRun = migrate(['--identities-out', json]);
  assert.equal(jsonRun.status, 0, jsonRun.stderr);
  assert.deepEqual(JSON.parse(readFileSync(json, 'utf8')).map((r: { email_norm: string }) => r.email_norm),
    ['ana.legacy@example.com', 'bia@gmail.com', 'caio@outlook.com', 'duda@gmail.com']);
  const shown = migrate(['--show-emails']);
  assert.ok(shown.stdout.includes('bia@gmail.com'), 'emails print only when asked');
});

test('the copied database serves the migrated people through pg_session_jwt with zero auth.users rows', async () => {
  const keys = await issuer();
  const s = session(target, keys);
  await s.begin();
  try {
    await s.asUser({ id: PEOPLE[0].id, email: 'ana.legacy@example.com', sessionId: randomUUID() });
    const ranking = await s.call<{ items: Array<{ game: { id: string }; would_play_count: number }> }>('club_ranking($1, $2)', [club, '2026-12']);
    assert.deepEqual(ranking.items.map((item) => [item.game.id, item.would_play_count]), [[GAMES[1], 2], [GAMES[2], 0]]);
    assert.deepEqual(await s.call('ensure_profile($1)', [PEOPLE[0].id]), { id: PEOPLE[0].id, created: false });
    await s.asUser({ id: PEOPLE[3].id, email: 'duda@gmail.com', sessionId: randomUUID() });
    await s.resetLimits();
    const pending = await s.call<Array<{ club_id: string }>>('my_pending_votes()');
    assert.deepEqual(pending.map((p) => p.club_id), [club]);
    await s.call('cast_vote($1, $2, $3, $4)', [club, '2026-12', GAMES[1], 'would_play']);
  } finally {
    await target.query('ROLLBACK');
  }
});

test('a copy that does not match the source fails verification and rolls the target back', async () => {
  const tables = ['public.games', 'public.profiles', 'public.votes'];
  const before = await counts(target, tables);
  await target.query(`CREATE FUNCTION public.parity_corrupt() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN NEW.title := NEW.title || ' (corrompido)'; RETURN NEW; END $$`);
  await target.query('CREATE TRIGGER parity_corrupt BEFORE INSERT ON public.games FOR EACH ROW EXECUTE FUNCTION public.parity_corrupt()');
  await target.query('ALTER TABLE public.games ENABLE ALWAYS TRIGGER parity_corrupt');
  try {
    const drift = migrate(['--execute', '--truncate-target']);
    assert.equal(drift.status, 2);
    assert.match(drift.stderr, /Schema drift[\s\S]*parity_corrupt/);
    const run = migrate(['--execute', '--truncate-target', '--allow-schema-drift']);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /Verification failed, target rolled back:\n {2}public\.games: /);
    assert.deepEqual(await counts(target, tables), before);
    assert.equal((await target.query("SELECT count(*)::int AS n FROM games WHERE title LIKE '%(corrompido)'")).rows[0].n, 0);
  } finally {
    await target.query('DROP TRIGGER parity_corrupt ON public.games');
    await target.query('DROP FUNCTION public.parity_corrupt()');
  }
});

test('a second execute into the now populated target is refused', async () => {
  const run = migrate(['--execute']);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /public\.profiles/);
});

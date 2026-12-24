import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { resolveIdentity } from '../../apps/cf-api/src/auth/store';
import { enqueuePush, registerInstallation, upsertSubscription } from '../../apps/cf-api/src/push/store';
import { createD1 } from '../../apps/cf-api/test/harness';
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
const BLANK_EMAIL = { id: id(8), email: '   ' };
const GAMES = [id(201), id(202), id(203)];
const SCRIPT = 'scripts/migration/supabase-to-neon.mjs';
const SECRET_EMAILS = ['ana.legacy@example.com', 'bia@gmail.com', 'caio@outlook.com', 'duda@gmail.com', 'caio.google@gmail.com'];

const asRole = (url: string, user: string) => {
  const parsed = new URL(url);
  parsed.username = user;
  return parsed.toString();
};

const OWNER_URL = asRole(URLS.copy, 'neondb_owner');
let source = new pg.Client({ connectionString: URLS.source });
const target = new pg.Client({ connectionString: URLS.copy });
const owner = new pg.Client({ connectionString: OWNER_URL });

function migrate(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH ?? '', SOURCE_DATABASE_URL: URLS.source, TARGET_DATABASE_URL: OWNER_URL, ...env },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function cutover(file: string) {
  await source.end();
  const { status, stderr } = spawnSync('psql', ['-X', '-q', '-f', `infra/app-db/cutover/${file}`, URLS.source], { encoding: 'utf8' });
  source = new pg.Client({ connectionString: URLS.source });
  await source.connect();
  assert.equal(status, 0, `${file}: ${stderr}`);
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
  for (const who of [NO_EMAIL, BLANK_EMAIL]) await source.query('INSERT INTO auth.users(id, email) VALUES ($1, $2)', [who.id, who.email]);
  for (const [n, game] of GAMES.entries()) await source.query('INSERT INTO games(id, title, duration_hours) VALUES ($1, $2, 12.5)', [game, `Jogo migrado ${n}`]);
  await source.query('UPDATE games SET rawg_id = 12345 WHERE id = $1', [GAMES[0]]);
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

const softDeleted = async (db: pg.Client) =>
  (await db.query('SELECT id::text AS id FROM public.profiles WHERE deleted_at IS NOT NULL ORDER BY id::text')).rows.map((r) => r.id as string);

const integrity = async () => (await target.query(
  `SELECT t.tgrelid::regclass::text || ' trigger ' || t.tgname AS name, concat_ws(' ', t.tgenabled, t.tgdeferrable, t.tginitdeferred) AS state
   FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public', 'private')
   UNION ALL
   SELECT co.conrelid::regclass::text || ' constraint ' || co.conname, concat_ws(' ', co.condeferrable, co.condeferred)
   FROM pg_constraint co JOIN pg_namespace n ON n.oid = co.connamespace WHERE co.contype = 'f' AND n.nspname IN ('public', 'private')
   ORDER BY 1`)).rows;

const GUARDED = ['public.profiles', 'public.games', 'public.votes', 'public.favorite_games', 'public.club_memberships'];

before(async () => {
  await Promise.all([source.connect(), target.connect(), owner.connect()]);
  await owner.query('CREATE SEQUENCE IF NOT EXISTS private.parity_counter');
  ({ club } = await populateSource());
});

after(async () => {
  await Promise.all([source.end(), target.end(), owner.end()]);
});

test('reapplying Neon setup preserves the source default privileges for future public objects', async () => {
  const defaults = `SELECT a.defaclobjtype AS kind, r.rolname, p.privilege_type, p.is_grantable
    FROM pg_default_acl a
    CROSS JOIN LATERAL aclexplode(a.defaclacl) p
    JOIN pg_roles r ON r.oid = p.grantee
    WHERE a.defaclrole = (SELECT relowner FROM pg_class WHERE oid = 'public.profiles'::regclass)
      AND a.defaclnamespace = 'public'::regnamespace
      AND r.rolname IN ('anon', 'authenticated', 'service_role')
    ORDER BY 1, 2, 3, 4`;
  const expected = (await source.query(defaults)).rows;
  assert.ok(expected.length > 0);
  assert.deepEqual((await target.query(defaults)).rows, expected);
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
  assert.equal(sourceProfiles, PEOPLE.length + 4);
});

test('--truncate-target refuses a target that CI already migrates, because that is the live database', async () => {
  const before = await counts(target, ['public.profiles', 'public.theme_catalog']);
  await target.query('CREATE SCHEMA app_migrations; CREATE TABLE app_migrations.history (version text PRIMARY KEY)');
  try {
    const run = migrate(['--execute', '--truncate-target']);
    assert.equal(run.status, 2, run.stdout + run.stderr);
    assert.match(run.stderr, /live database/);
    assert.deepEqual(await counts(target, ['public.profiles', 'public.theme_catalog']), before);
  } finally {
    await target.query('DROP SCHEMA app_migrations CASCADE');
  }
});

async function refusedMap(content: string) {
  const map = join(URLS.work, `refused-map-${randomUUID()}.json`);
  const out = join(URLS.work, `refused-identities-${randomUUID()}.sql`);
  writeFileSync(map, content);
  const before = await counts(target, GUARDED);
  assert.equal(before['public.profiles'], 0, 'an accepted map would fill the target');
  const run = migrate(['--execute', '--truncate-target', '--identities-out', out, '--email-map', map]);
  assert.equal(run.status, 2, `${content} is refused: ${run.stdout}${run.stderr}`);
  assert.equal(existsSync(out), false);
  assert.deepEqual(await counts(target, GUARDED), before);
  assert.doesNotMatch(run.stdout + run.stderr, /@/, 'a refusal prints no email');
  return run.stderr;
}

test('--email-map refuses an email key that matches no exported account, without printing it', async () => {
  const stderr = await refusedMap(JSON.stringify({ [PEOPLE[2].id]: 'caio.google@gmail.com', 'anna.legacy@example.com': 'ana@gmail.com' }));
  assert.match(stderr, /Unmatched --email-map keys: 1\b/);
  assert.ok(!stderr.includes(PEOPLE[2].id), 'a matched key is not blamed');
});

test('--email-map refuses a user id key that matches no exported account and names it', async () => {
  const stderr = await refusedMap(JSON.stringify({ [id(99)]: 'caio.google@gmail.com', 'typo@example.com': 'ana@gmail.com' }));
  assert.match(stderr, /Unmatched --email-map keys: 2\b/);
  assert.ok(stderr.includes(id(99)));
});

test('--email-map refuses keys of accounts the export leaves out', async () => {
  for (const key of [DELETED.email, DELETED.id, ANONYMOUS.id]) {
    assert.match(await refusedMap(JSON.stringify({ [key]: 'someone@gmail.com' })), /Unmatched --email-map keys: 1\b/);
  }
});

test('--email-map refuses two keys for one account instead of ignoring one of them', async () => {
  const [, , caio] = PEOPLE;
  const stderr = await refusedMap(JSON.stringify({ [caio.id]: 'caio.google@gmail.com', [caio.email]: 'caio.other@gmail.com' }));
  assert.ok(stderr.includes(caio.id));
  await refusedMap(JSON.stringify({ [caio.email]: 'caio.google@gmail.com', [caio.email.toUpperCase()]: 'caio.other@gmail.com' }));
});

test('--email-map refuses a file that is not a JSON object of strings, without echoing it', async () => {
  for (const content of ['null', '["bia@gmail.com"]', '"bia@gmail.com"', '{"bia@gmail.com": null}', '{"bia@gmail.com": bia@gmail.com}']) {
    assert.match(await refusedMap(content), /--email-map must be a JSON object/);
  }
});

function dryRunMap(content: string) {
  const map = join(URLS.work, `dry-run-map-${randomUUID()}.json`);
  writeFileSync(map, content);
  const run = migrate(['--email-map', map]);
  assert.doesNotMatch(run.stdout + run.stderr, /@/, 'the output prints no email');
  return run;
}

test('--email-map refuses a key written twice instead of keeping the last value', () => {
  const [, , caio, duda] = PEOPLE;
  for (const content of [
    `{"${caio.id}": "caio.google@gmail.com", "${caio.id}": "caio.other@gmail.com"}`,
    `{"${caio.email}": "caio.google@gmail.com", "\\u0063${caio.email.slice(1)}": "caio.other@gmail.com"}`,
    `{"${caio.id}": null, "${caio.id}": "caio.google@gmail.com"}`,
  ]) {
    const run = dryRunMap(content);
    assert.equal(run.status, 2, `${content} is refused: ${run.stdout}`);
    assert.match(run.stderr, /--email-map repeats a key/);
  }
  const accepted = dryRunMap(`{"${caio.id}": "caio.google@gmail.com", "${duda.email}": "\\"duda\\"@gmail.com"}`);
  assert.equal(accepted.status, 0, accepted.stderr);
});

test('--email-map refuses a value that is not an email, blank included, and names only user id keys', () => {
  const [ana, bia, caio] = PEOPLE;
  const values = ['', '   ', 'caio.google', 'caio@gmail', 'caio@@gmail.com', 'caio@x@gmail.com', '@gmail.com', 'caio@', 'caio google@gmail.com', 'caio@gmail .com', 'caio@gmail..com', 'caio@gmail.com.'];
  const accepted = values.filter((value) => dryRunMap(JSON.stringify({ [caio.id]: value })).status !== 2);
  assert.deepEqual(accepted, [], 'values the script accepted');
  const run = dryRunMap(JSON.stringify({ [caio.id]: 'caio.google', [ana.email]: '', [bia.id]: ' Bia.Google@gmail.com ' }));
  assert.match(run.stderr, /Invalid Google email in --email-map entries: 2\b/);
  assert.ok(run.stderr.includes(caio.id));
  assert.ok(!run.stderr.includes(bia.id), 'a valid entry is not blamed');
});

test('--email-map refuses an empty path', () => {
  const run = migrate(['--email-map', '']);
  assert.equal(run.status, 2, run.stdout);
  assert.match(run.stderr, /--email-map needs a file path/);
});

test('a refusal counts a key that is neither a user id nor an email without printing it', () => {
  const run = dryRunMap(JSON.stringify({ [id(99)]: 'caio.google@gmail.com', 'ana.legacyexample.com': 'ana@gmail.com' }));
  assert.equal(run.status, 2, run.stdout);
  assert.match(run.stderr, /Unmatched --email-map keys: 2\b/);
  assert.ok(run.stderr.includes(id(99)));
  assert.ok(!run.stderr.includes('ana.legacyexample.com'));
});

test('a dry run checks --email-map even when it exports nothing', () => {
  const map = join(URLS.work, 'dry-run-map.json');
  writeFileSync(map, JSON.stringify({ [id(99)]: 'caio.google@gmail.com' }));
  const run = migrate(['--email-map', map]);
  assert.equal(run.status, 2, run.stdout);
  assert.ok(run.stderr.includes(id(99)));
});

test('needsGoogleEmail lists exactly the exported members the Worker refuses to link without a Workspace claim', async () => {
  const [ana, bia, , duda] = PEOPLE;
  const map = join(URLS.work, 'linkable-map.json');
  const out = join(URLS.work, 'linkable-identities.sql');
  const report = join(URLS.work, 'linkable-report.json');
  writeFileSync(map, JSON.stringify({
    ' CAIO@outlook.com': 'Caio.Google@GoogleMail.com',
    [duda.id]: 'duda@notgmail.com',
    [NO_EMAIL.id]: 'found.later@gmail.com',
  }));
  await source.query('UPDATE auth.users SET email = $2 WHERE id = $1', [bia.id, 'Bia+Clube@gmail.com']);
  try {
    const run = migrate(['--identities-out', out, '--email-map', map, '--report', report]);
    assert.equal(run.status, 0, run.stderr);
  } finally {
    await source.query('UPDATE auth.users SET email = $2 WHERE id = $1', [bia.id, bia.email]);
  }
  const { exported, needsGoogleEmail, withoutEmail } = JSON.parse(readFileSync(report, 'utf8')).identities;
  assert.equal(exported, PEOPLE.length + 1);
  assert.deepEqual(withoutEmail, [BLANK_EMAIL.id]);
  assert.deepEqual(needsGoogleEmail, [ana.id, bia.id, duda.id]);

  const { d1, sqlite } = createD1();
  sqlite.exec(readFileSync(out, 'utf8'));
  const seeded = sqlite.prepare('SELECT user_id, email_norm FROM auth_identities ORDER BY created_at').all() as Array<{ user_id: string; email_norm: string }>;
  const refused: string[] = [];
  for (const { user_id, email_norm } of seeded) {
    const googleEmail = email_norm.replace(/\+[^@]*/, '');
    const linked = await resolveIdentity(d1, { sub: `google-${user_id}`, email: googleEmail, hostedDomain: null, name: null, picture: null }, Date.now());
    if (linked?.userId !== user_id) refused.push(user_id);
  }
  assert.equal(seeded.length, exported);
  assert.deepEqual(refused, needsGoogleEmail);
});

test('a source frozen for the cutover copies like an open one: its gate is no schema drift', async () => {
  const dryRun = () => {
    const run = migrate([]);
    assert.equal(run.status, 0, run.stderr);
    return { ...JSON.parse(run.stdout), elapsedMs: null };
  };
  const open = dryRun();
  await source.query(`DO $$ BEGIN
    IF to_regrole('authenticator') IS NULL THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF;
    IF to_regrole('supabase_admin') IS NULL THEN CREATE ROLE supabase_admin; END IF;
  END $$`);
  const listener = new pg.Client({ connectionString: asRole(URLS.source, 'authenticator') });
  await listener.connect();
  await listener.query('LISTEN "pgrst"');
  try {
    await cutover('freeze.sql');
    await assert.rejects(source.query('CREATE TABLE public.leak (id integer)'), { code: '25006' });
    assert.deepEqual(dryRun(), open);
    const run = migrate(['--execute', '--truncate-target']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(Number((await target.query('SELECT count(*) AS n FROM profiles')).rows[0].n), PEOPLE.length + 4);
  } finally {
    await cutover('unfreeze.sql');
    await listener.end();
  }
});

test('the cutover scripts refuse a Neon database', async () => {
  for (const file of ['freeze.sql', 'moved.sql', 'unfreeze.sql', 'check.sql']) {
    const { status, stderr } = spawnSync('psql', ['-X', '-q', '-f', `infra/app-db/cutover/${file}`, OWNER_URL], { encoding: 'utf8' });
    assert.notEqual(status, 0, file);
    assert.match(stderr, /not a Supabase database/, file);
  }
  const { rows } = await target.query("SELECT to_regnamespace('cutover') AS schema, count(*)::int AS settings FROM pg_db_role_setting WHERE 'default_transaction_read_only=on' = ANY (setconfig)");
  assert.deepEqual(rows, [{ schema: null, settings: 0 }]);
});

test('execute copies every table 1:1 with checksums, keeps sequences and exports D1 identities', async () => {
  const sql = join(URLS.work, 'identities.sql');
  const json = join(URLS.work, 'identities.json');
  const report = join(URLS.work, 'report.json');
  const map = join(URLS.work, 'email-map.json');
  writeFileSync(map, JSON.stringify({ [PEOPLE[2].id]: 'Caio.Google@gmail.com' }));
  const catalog = await integrity();
  const run = migrate(['--execute', '--truncate-target', '--identities-out', sql, '--email-map', map, '--report', report]);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(await integrity(), catalog, 'every trigger and foreign key is back to its original state');
  for (const email of SECRET_EMAILS) assert.ok(!run.stdout.includes(email), 'stdout carries no email');
  const result = JSON.parse(readFileSync(report, 'utf8'));
  assert.equal(result.committed, true);
  assert.equal((await target.query('SELECT rawg_id FROM games WHERE id = $1', [GAMES[0]])).rows[0].rawg_id, 12345);
  await assert.rejects(target.query('UPDATE games SET rawg_id = 12345 WHERE id = $1', [GAMES[1]]), { code: '23505' });
  assert.ok(result.elapsedMs < 60_000, `${result.elapsedMs} ms`);
  assert.deepEqual(result.identities, { exported: 4, overridden: 1, withoutEmail: [NO_EMAIL.id, BLANK_EMAIL.id], needsGoogleEmail: [PEOPLE[0].id] });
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
  assert.equal(statSync(sql).mode & 0o777, 0o600);
  assert.equal(result.softDeleted, 1);
  assert.deepEqual(await softDeleted(target), [DELETED.id]);
  assert.deepEqual((await target.query('SELECT user_id::text AS id FROM private.deleted_accounts')).rows.map((r) => r.id), [DELETED.id]);
  assert.deepEqual((await target.query('SELECT last_value::int AS v, is_called FROM private.parity_counter')).rows[0], { v: 42, is_called: false });
  assert.equal((await target.query("SELECT nextval('private.parity_counter')::int AS v")).rows[0].v, 42);
  assert.equal((await target.query("SELECT to_regclass('auth_compat.users') AS t")).rows[0].t, null);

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
  const catalog = await integrity();
  try {
    const drift = migrate(['--execute', '--truncate-target']);
    assert.equal(drift.status, 2);
    assert.match(drift.stderr, /Schema drift[\s\S]*parity_corrupt/);
    const run = migrate(['--execute', '--truncate-target', '--allow-schema-drift']);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /Verification failed, target rolled back:\n {2}public\.games: /);
    assert.deepEqual(await counts(target, tables), before);
    assert.equal((await target.query("SELECT count(*)::int AS n FROM games WHERE title LIKE '%(corrompido)'")).rows[0].n, 0);
    assert.deepEqual(await integrity(), catalog);
  } finally {
    await target.query('DROP TRIGGER parity_corrupt ON public.games');
    await target.query('DROP FUNCTION public.parity_corrupt()');
  }
});

test('a source role subject to RLS is refused before the target is touched, and the snapshot refuses filtered reads', async () => {
  await source.query(`CREATE ROLE parity_reader LOGIN NOBYPASSRLS;
    GRANT USAGE ON SCHEMA public, private, auth, extensions TO parity_reader;
    GRANT SELECT ON ALL TABLES IN SCHEMA public, private, auth TO parity_reader;
    GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, private TO parity_reader;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO parity_reader`);
  const reader = new pg.Client({ connectionString: asRole(URLS.source, 'parity_reader') });
  try {
    const before = await counts(target, GUARDED);
    assert.ok(before['public.profiles'] > 0);
    const out = join(URLS.work, 'reader-identities.sql');
    const run = migrate(['--execute', '--truncate-target', '--identities-out', out], { SOURCE_DATABASE_URL: asRole(URLS.source, 'parity_reader') });
    assert.equal(run.status, 2, run.stderr);
    assert.match(run.stderr, /parity_reader is subject to row-level security/);
    assert.deepEqual(await counts(target, GUARDED), before);
    assert.equal(existsSync(out), false);

    await reader.connect();
    await reader.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await reader.query('SET LOCAL row_security = off');
    await assert.rejects(reader.query('SELECT count(*) FROM public.profiles'), /row-level security/);
  } finally {
    await reader.end().catch(() => undefined);
    await source.query('DROP OWNED BY parity_reader; DROP ROLE parity_reader');
  }
});

test('a soft-deleted Supabase account stays deleted on Neon and leaves identities and trending', async () => {
  const duda = PEOPLE[3];
  const trending = async () => (await target.query<{ v: Array<{ game_id: string }> }>('SELECT trending_signals(30, 7, 1, 0) AS v'))
    .rows[0].v.map((x) => x.game_id);
  assert.ok((await trending()).includes(GAMES[2]), 'the plain copy counts Duda in trending');
  await source.query("UPDATE auth.users SET deleted_at = now() - interval '1 day' WHERE id = $1", [duda.id]);
  try {
    const sql = join(URLS.work, 'soft-identities.sql');
    const report = join(URLS.work, 'soft-report.json');
    const run = migrate(['--execute', '--truncate-target', '--identities-out', sql, '--report', report]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(JSON.parse(readFileSync(report, 'utf8')).softDeleted, 2);
    const expected = [DELETED.id, duda.id].sort();
    assert.deepEqual(await softDeleted(target), expected);
    assert.deepEqual((await target.query('SELECT user_id::text AS id FROM private.deleted_accounts ORDER BY 1')).rows.map((r) => r.id), expected);
    const epoch = 'SELECT extract(epoch FROM deleted_at)::text AS at FROM';
    assert.equal((await target.query(`${epoch} public.profiles WHERE id = $1`, [duda.id])).rows[0].at,
      (await source.query(`${epoch} auth.users WHERE id = $1`, [duda.id])).rows[0].at);
    const identities = readFileSync(sql, 'utf8');
    assert.ok(!identities.includes(duda.id) && !identities.includes('duda@gmail.com'));
    assert.ok(identities.includes(PEOPLE[1].id));
    const games = await trending();
    assert.ok(games.includes(GAMES[1]));
    assert.ok(!games.includes(GAMES[2]), 'activity of a soft-deleted account leaves trending');

    const s = session(target, await issuer());
    await s.begin();
    try {
      const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);
      await s.asUser({ id: PEOPLE[0].id, email: 'ana.legacy@example.com', sessionId: randomUUID() });
      const members = await s.rows<{ user_id: string }>('SELECT user_id::text FROM club_member_list($1) ORDER BY user_id', [club]);
      assert.deepEqual(members.map((m) => m.user_id), PEOPLE.slice(0, 3).map((p) => p.id).sort());
      for (const sort of ['active', 'name', 'suggested']) {
        await s.resetLimits();
        assert.ok(!ids((await s.call<{ items: Array<{ id: string }> }>('search_people($1, $2)', [null, sort])).items).includes(duda.id));
      }
      await s.resetLimits();
      assert.deepEqual(ids((await s.call<{ items: Array<{ id: string }> }>('search_people($1)', ['Duda'])).items), []);
      assert.equal(await s.call('follow_counts($1)', [duda.id]), null);
      for (const table of ['profiles WHERE id', 'game_logs WHERE user_id', 'votes WHERE user_id', 'club_memberships WHERE user_id']) {
        assert.deepEqual(await s.rows(`SELECT 1 FROM ${table} = $1`, [duda.id]), [], `a copied soft-deleted account shows in ${table}`);
      }
      await s.asAnon();
      await s.resetLimits();
      assert.deepEqual(ids((await s.call<{ items: Array<{ id: string }> }>('search_people($1)', ['Duda'])).items), []);
    } finally {
      await target.query('ROLLBACK');
    }
  } finally {
    await source.query('UPDATE auth.users SET deleted_at = NULL WHERE id = $1', [duda.id]);
  }
});

test('--truncate-target refuses when a table it would not copy references one it would empty', async () => {
  await target.query('CREATE SCHEMA parity_external');
  await target.query('CREATE TABLE parity_external.keep_me (person uuid REFERENCES public.profiles(id))');
  await target.query('INSERT INTO parity_external.keep_me VALUES ($1)', [PEOPLE[0].id]);
  try {
    const before = await counts(target, [...GUARDED, 'parity_external.keep_me']);
    const external = migrate(['--execute', '--truncate-target']);
    assert.equal(external.status, 2, external.stderr);
    assert.match(external.stderr, /parity_external\.keep_me -> public\.profiles/);
    assert.deepEqual(await counts(target, [...GUARDED, 'parity_external.keep_me']), before);
  } finally {
    await target.query('DROP SCHEMA parity_external CASCADE');
  }
  const before = await counts(target, GUARDED);
  assert.equal(before['public.favorite_games'], 3);
  const skipped = migrate(['--execute', '--truncate-target', '--skip', 'public.favorite_games']);
  assert.equal(skipped.status, 2, skipped.stderr);
  assert.match(skipped.stderr, /public\.favorite_games -> public\.profiles/);
  assert.deepEqual(await counts(target, GUARDED), before);
});

test('--truncate-target refuses when a table it would not copy inherits from any table it would empty', async () => {
  await target.query('CREATE SCHEMA parity_heirs');
  await target.query('CREATE TABLE parity_heirs.old_votes () INHERITS (public.votes)');
  await target.query('INSERT INTO parity_heirs.old_votes SELECT * FROM ONLY public.votes LIMIT 1');
  try {
    const tables = [...GUARDED, 'parity_heirs.old_votes'];
    const before = await counts(target, tables);
    assert.equal(before['parity_heirs.old_votes'], 1);
    const run = migrate(['--execute', '--truncate-target']);
    assert.equal(run.status, 2, run.stderr);
    assert.match(run.stderr, /parity_heirs\.old_votes inherits public\.votes/);
    assert.deepEqual(await counts(target, tables), before);
  } finally {
    await target.query('DROP SCHEMA parity_heirs CASCADE');
  }
});

test('--identities-out is written only after every guard passes, always with mode 600', async () => {
  const file = join(URLS.work, 'identities-existing.sql');
  writeFileSync(file, 'sentinel\n');
  chmodSync(file, 0o644);
  const refused = migrate(['--execute', '--identities-out', file]);
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /already hold rows/);
  assert.equal(readFileSync(file, 'utf8'), 'sentinel\n');
  assert.equal(statSync(file).mode & 0o777, 0o644);
  const run = migrate(['--execute', '--truncate-target', '--identities-out', file]);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.match(readFileSync(file, 'utf8'), /^INSERT OR IGNORE INTO auth_identities/);
});

test('sequences restart inside the copy transaction: a rollback keeps them and a commit clears every copied id', async () => {
  const ddl = `CREATE TABLE private.parity_serial (id serial PRIMARY KEY, label text NOT NULL);
    CREATE TABLE private.parity_identity (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, label text NOT NULL)`;
  const drop = 'DROP TABLE IF EXISTS private.parity_serial, private.parity_identity';
  const ids = async (table: string) => (await target.query(`SELECT id, label FROM ${table} ORDER BY id`)).rows.map((r) => [r.id, r.label]);
  await Promise.all([source.query(ddl), owner.query(ddl)]);
  try {
    for (const table of ['private.parity_serial', 'private.parity_identity']) {
      await source.query(`INSERT INTO ${table} (label) VALUES ('a')`);
      await target.query(`INSERT INTO ${table} (label) VALUES ('x'), ('y')`);
    }
    await target.query(`CREATE FUNCTION private.parity_mangle() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW.label := NEW.label || '!'; RETURN NEW; END $$`);
    for (const table of ['private.parity_serial', 'private.parity_identity']) {
      await target.query(`CREATE TRIGGER parity_mangle BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION private.parity_mangle()`);
      await target.query(`ALTER TABLE ${table} ENABLE ALWAYS TRIGGER parity_mangle`);
    }
    const failed = migrate(['--execute', '--truncate-target', '--allow-schema-drift']);
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, /Verification failed, target rolled back:[\s\S]*private\.parity_identity: [\s\S]*private\.parity_serial: /);
    for (const table of ['private.parity_serial', 'private.parity_identity']) {
      await target.query(`DROP TRIGGER parity_mangle ON ${table}`);
      assert.deepEqual(await ids(table), [[1, 'x'], [2, 'y']], table);
      assert.equal((await target.query(`INSERT INTO ${table} (label) VALUES ('z') RETURNING id`)).rows[0].id, 3, `${table} keeps its sequence`);
    }
    await target.query('DROP FUNCTION private.parity_mangle()');

    await source.query('INSERT INTO private.parity_serial (id, label) VALUES (2, $1)', ['b']);
    await source.query('INSERT INTO private.parity_identity (id, label) OVERRIDING SYSTEM VALUE VALUES (2, $1)', ['b']);
    const report = join(URLS.work, 'sequence-report.json');
    const run = migrate(['--execute', '--truncate-target', '--report', report]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(JSON.parse(readFileSync(report, 'utf8')).sequences, 3);
    for (const table of ['private.parity_serial', 'private.parity_identity']) {
      assert.deepEqual(await ids(table), [[1, 'a'], [2, 'b']], table);
      assert.equal((await target.query(`INSERT INTO ${table} (label) VALUES ('c') RETURNING id`)).rows[0].id, 3, `${table} continues after the copied ids`);
    }
  } finally {
    await target.query('DROP FUNCTION IF EXISTS private.parity_mangle() CASCADE');
    await Promise.all([source.query(drop), target.query(drop)]);
  }
});

test('the copy silences enabled triggers and defers foreign keys of the tables it writes, quoting every name, and restores both on commit and on rollback', async () => {
  const a = 'private."parity ""cycle"" a"';
  const b = 'private."parity cycle b"';
  const ddl = `CREATE FUNCTION private.parity_tag() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.label := NEW.label || '!'; RETURN NEW; END $$;
    CREATE TABLE ${a} (id integer PRIMARY KEY, b_id integer NOT NULL, label text NOT NULL);
    CREATE TABLE ${b} (id integer PRIMARY KEY, a_id integer NOT NULL, label text NOT NULL,
      CONSTRAINT "b ""to"" a" FOREIGN KEY (a_id) REFERENCES ${a} (id) DEFERRABLE INITIALLY IMMEDIATE);
    ALTER TABLE ${a} ADD CONSTRAINT "a ""to"" b" FOREIGN KEY (b_id) REFERENCES ${b} (id);
    CREATE TRIGGER "tag ""origin""" BEFORE INSERT ON ${a} FOR EACH ROW EXECUTE FUNCTION private.parity_tag();
    CREATE TRIGGER "tag disabled" BEFORE INSERT ON ${b} FOR EACH ROW EXECUTE FUNCTION private.parity_tag();
    ALTER TABLE ${b} DISABLE TRIGGER "tag disabled";
    CREATE TRIGGER "tag replica" BEFORE INSERT ON ${b} FOR EACH ROW EXECUTE FUNCTION private.parity_tag();
    ALTER TABLE ${b} ENABLE REPLICA TRIGGER "tag replica"`;
  const drop = `DROP TABLE IF EXISTS ${a}, ${b}; DROP FUNCTION IF EXISTS private.parity_tag()`;
  const rows = async (db: pg.Client) => (await db.query(
    `SELECT 'a' AS t, id, label FROM ${a} UNION ALL SELECT 'b', id, label FROM ${b} ORDER BY 1, 2`)).rows;
  const loaded = [{ t: 'a', id: 1, label: 'a!' }, { t: 'b', id: 1, label: 'b' }];
  await Promise.all([source.query(ddl), owner.query(ddl)]);
  try {
    await source.query(`BEGIN; SET CONSTRAINTS ALL DEFERRED;
      INSERT INTO ${b} VALUES (1, 1, 'b'); INSERT INTO ${a} VALUES (1, 1, 'a'); COMMIT`);
    assert.deepEqual(await rows(source), loaded);
    const catalog = await integrity();
    const report = join(URLS.work, 'guards-report.json');
    const run = migrate(['--execute', '--truncate-target', '--report', report]);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(await rows(target), loaded, 'the enabled trigger stayed silent and the cycle loaded');
    assert.deepEqual(await integrity(), catalog);
    const { suspended } = JSON.parse(readFileSync(report, 'utf8'));
    assert.ok(suspended.triggers > 0 && suspended.foreignKeys > 0, JSON.stringify(suspended));
    await assert.rejects(owner.query(`INSERT INTO ${a} VALUES (2, 99, 'x')`), { code: '23503' });
    assert.equal((await owner.query(`INSERT INTO ${a} VALUES (2, 1, 'x') RETURNING label`)).rows[0].label, 'x!');
    await owner.query(`DELETE FROM ${a} WHERE id = 2`);

    await source.query(`ALTER TABLE ${b} DROP CONSTRAINT "b ""to"" a"; INSERT INTO ${b} VALUES (2, 99, 'orphan')`);
    const orphan = migrate(['--execute', '--truncate-target']);
    assert.equal(orphan.status, 1, orphan.stderr);
    assert.match(orphan.stderr, /Verification failed, target rolled back:[\s\S]*private\."parity cycle b"\.b "to" a: 1 rows/);
    assert.deepEqual(await rows(target), loaded);
    assert.deepEqual(await integrity(), catalog);
  } finally {
    await Promise.all([source.query(drop), target.query(drop)]);
  }
});

type RoundTrips = Record<'source' | 'target', { roundTrips: number; largestBatch: number }>;

function measured(args: string[]): RoundTrips {
  const out = join(URLS.work, `round-trips-${randomUUID()}.json`);
  const run = migrate(args, { NODE_OPTIONS: `--import=${new URL('./pg-round-trips.mjs', import.meta.url).pathname}`, PG_ROUND_TRIPS_OUT: out });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(readFileSync(out, 'utf8'));
}

test('the copy spends one source and one target round trip per batch of rows, none per empty table, and never sends more than a batch', async () => {
  const BATCH = 1000;
  const empty = Array.from({ length: 12 }, (_, n) => `private."parity ""empty"" ${n}"`);
  const filled: Record<string, number> = { 'private."parity exact"': BATCH, 'private."parity double"': 2 * BATCH, 'private."parity ""over"""': 2 * BATCH + 1 };
  const ddl = (tables: string[]) => tables.map((table) => `CREATE TABLE ${table} (id integer PRIMARY KEY, label text NOT NULL)`).join(';\n');
  const drop = `DROP TABLE IF EXISTS ${[...empty, ...Object.keys(filled)].join(', ')}`;
  const trips = (run: RoundTrips) => ({ source: run.source.roundTrips, target: run.target.roundTrips });
  const added = (run: RoundTrips, base: RoundTrips) => ({ source: run.source.roundTrips - base.source.roundTrips, target: run.target.roundTrips - base.target.roundTrips });
  try {
    const base = measured(['--execute', '--truncate-target']);
    await Promise.all([source.query(ddl(empty)), owner.query(ddl(empty))]);
    assert.deepEqual(trips(measured(['--execute', '--truncate-target'])), trips(base), 'empty tables cost no round trip');

    await Promise.all([source.query(ddl(Object.keys(filled))), owner.query(ddl(Object.keys(filled)))]);
    for (const [table, rows] of Object.entries(filled)) {
      await source.query(`INSERT INTO ${table} SELECT g, 'linha ' || g FROM generate_series(1, $1::int) g`, [rows]);
    }
    const full = measured(['--execute', '--truncate-target']);
    const batches = Object.values(filled).reduce((sum, rows) => sum + Math.ceil(rows / BATCH), 0);
    assert.deepEqual(added(full, base), { source: batches, target: batches });
    assert.equal(full.target.largestBatch, BATCH);
    for (const table of Object.keys(filled)) {
      const checksum = `SELECT count(*)::int AS n, md5(string_agg(md5(t::text), '' ORDER BY id)) AS sum FROM ${table} t`;
      const [a, b] = await Promise.all([source.query(checksum), target.query(checksum)]);
      assert.deepEqual(b.rows[0], a.rows[0], table);
      assert.equal(a.rows[0].n, filled[table]);
    }
  } finally {
    await Promise.all([source.query(drop), owner.query(drop)]);
  }
});

test('a second execute into the now populated target is refused', async () => {
  const run = migrate(['--execute']);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /public\.profiles/);
});

test('--push-out moves every live web subscription and phone to D1, so the first push after the cut reaches them', async () => {
  const file = join(URLS.work, 'push.sql');
  const PROJECT = 'expo-project';
  const endpoint = (n: number) => `https://fcm.googleapis.com/fcm/send/secret-${n}`;
  const token = (n: number) => `ExponentPushToken[secretToken${n}]`;
  await source.query('INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4), ($5, $6, $3, $4)', [
    PEOPLE[0].id, endpoint(1), "p256'dh", 'auth', PEOPLE[1].id, endpoint(2),
  ]);
  await source.query(
    `INSERT INTO native_push_installations (user_id, installation_id, expo_push_token, project_id, platform, active) VALUES
     ($1, 'phone-of-ana', $2, $5, 'ios', true), ($1, 'old-phone-of-ana', $3, $5, 'android', false), ($1, 'other-build', $4, 'other-project', 'ios', true)`,
    [PEOPLE[0].id, token(1), token(2), token(3), PROJECT],
  );
  try {
    const refused = migrate(['--push-out', file]);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /EXPO_PROJECT_ID/);
    assert.ok(!existsSync(file));

    const run = migrate(['--push-out', file], { EXPO_PROJECT_ID: PROJECT });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout).push, { subscriptions: 2, installations: 1, otherProjects: 1 });
    assert.ok(!/secret|p256/.test(run.stdout + run.stderr), 'no endpoint, key or token is printed');
    assert.equal(statSync(file).mode & 0o777, 0o600);

    const { d1, sqlite } = createD1();
    const sql = readFileSync(file, 'utf8');
    sqlite.exec(sql);
    sqlite.exec(sql);
    const message = { title: 'Oi', body: '', url: '/inicio', tag: 't' };
    const queued = await enqueuePush(d1, { eventKey: 'first-after-cut', message, userIds: PEOPLE.map((person) => person.id), channels: ['web', 'expo'] }, Date.now());
    assert.equal(queued.queued, 3);
    assert.equal(await upsertSubscription(d1, { userId: PEOPLE[0].id, endpoint: endpoint(1), p256dh: "p256'dh", auth: 'auth', userAgent: null }, Date.now()), 'saved');
    const again = await registerInstallation(d1, { userId: PEOPLE[0].id, installationId: 'phone-of-ana', expoPushToken: token(1), platform: 'ios', appVersion: null }, Date.now());
    assert.deepEqual([again.kind, again.kind === 'linked' && again.rotated], ['linked', false]);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM native_push_installations').get()?.n, 1);
  } finally {
    await source.query('DELETE FROM push_subscriptions');
    await source.query('DELETE FROM native_push_installations');
  }
});

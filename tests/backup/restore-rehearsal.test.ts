import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';
import { startFakeS3 } from './fake-s3.mjs';

const run = promisify(execFile);
const LIVE = process.env.RESTORE_LIVE_URL!;
const CATALOG_SERVER = process.env.RESTORE_CATALOG_URL!;
const EMPTY = process.env.RESTORE_EMPTY_URL!;
const APP_ROLES = ['anon', 'anonymous', 'authenticated', 'authenticator', 'service_role'];
const CATALOG_ROLES = ['catalog_app', 'catalog_publisher', 'catalog_reader', 'catalog_web'];
const ANA = randomUUID();
const BIA = randomUUID();
let s3: Awaited<ReturnType<typeof startFakeS3>>;

function urlFor(cluster: string, database: string, user = 'neondb_owner') {
  const url = new URL(cluster);
  url.pathname = `/${database}`;
  url.username = user;
  return url.href;
}

async function connected<T>(url: string, body: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await body(client);
  } finally {
    await client.end();
  }
}
const sql = (url: string, text: string) => connected(url, async (client) => (await client.query(text)).rows);

async function script(name: string, args: string[], env: Record<string, string> = {}) {
  const options = {
    env: {
      PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', NODE_NO_WARNINGS: '1',
      MEDIA_S3_ENDPOINT: s3.endpoint, MEDIA_S3_ACCESS_KEY_ID: 'fake-key', MEDIA_S3_SECRET_ACCESS_KEY: 'fake-secret-value',
      MEDIA_PRIVATE_BUCKET: 'clubedojogo-private', BACKUP_ENCRYPTION_KEY: 'a-backup-passphrase-of-at-least-32-characters', ...env,
    },
    maxBuffer: 64 * 1024 * 1024,
  };
  return run(process.execPath, [`scripts/backup/${name}`, ...args], options)
    .then(({ stdout, stderr }) => ({ code: 0, stdout, output: stdout + stderr }))
    .catch((error) => ({ code: error.code as number, stdout: error.stdout as string, output: `${error.stdout}${error.stderr}` }));
}

async function backUp(source: string, env: Record<string, string>) {
  const result = await script('pg-backup-r2.mjs', [source], env);
  assert.equal(result.code, 0, result.output);
  return JSON.parse(result.stdout) as { key: string; access: { grants: number; policies: number; roles: number; objects: number } };
}

async function schemaWithGrants(url: string) {
  const { stdout } = await run('pg_dump', ['--schema-only', `--dbname=${url}`], { maxBuffer: 64 * 1024 * 1024 });
  return stdout.split('\n')
    .filter((line) => line && !/^(--|\\|ALTER SCHEMA auth OWNER TO|GRANT USAGE ON SCHEMA auth TO neondb_owner;)/.test(line))
    .map((line) => line.replace(/[()]/g, '').replace(/^(CREATE POLICY .*? TO )([\w, ]+?)( USING| WITH|;)/, (_, start, roles, end) => `${start}${roles.split(', ').sort().join(', ')}${end}`))
    .sort();
}

async function roleDefinitions(cluster: string, names: string[]) {
  const { stdout } = await run('pg_dumpall', ['--roles-only', '--no-role-passwords', `--dbname=${cluster}`]);
  return stdout.split('\n').filter((line) => names.some((name) => new RegExp(`^(ALTER|GRANT) .*\\b${name}\\b`).test(line)))
    .filter((line) => !/^GRANT \w+ TO neondb_owner WITH ADMIN OPTION, INHERIT FALSE, SET FALSE/.test(line))
    .map((line) => line.replace(/ GRANTED BY \w+;$/, ';').replace(/ (NO)?LOGIN\b/, '')).sort();
}

const REACH = `
  SELECT r.rolname || ' ' || n.nspname || '.' || c.relname || ' ' || p AS reach
  FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) p
  WHERE r.rolname = ANY ($1) AND c.relkind IN ('r', 'v', 'm', 'p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    AND (has_table_privilege(r.oid, c.oid, p) OR (p IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') AND has_any_column_privilege(r.oid, c.oid, p)))
  UNION ALL
  SELECT r.rolname || ' runs ' || f.oid::regprocedure FROM pg_roles r CROSS JOIN pg_proc f JOIN pg_namespace n ON n.oid = f.pronamespace
  WHERE r.rolname = ANY ($1) AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' AND has_function_privilege(r.oid, f.oid, 'EXECUTE')
  ORDER BY 1`;
const reach = (url: string, roles: string[]) => connected(url, async (client) => (await client.query(REACH, [roles])).rows.map((row) => row.reach as string));
const fingerprints = async (url: string) => (await run('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-f', 'scripts/backup/table-fingerprints.sql', `--dbname=${url}`])).stdout;

const LIVE_CLUB = urlFor(LIVE, 'club');
const LIVE_CATALOG = urlFor(CATALOG_SERVER, 'catalog');
const CLUB = urlFor(EMPTY, 'club_restored');
const OLDER = urlFor(EMPTY, 'club_older');
const CATALOG = urlFor(EMPTY, 'catalog_restored');

before(async () => {
  s3 = await startFakeS3('clubedojogo-private');
  const versions = (await readdir('supabase/migrations')).map((file) => file.slice(0, 14));
  await connected(LIVE_CLUB, async (client) => {
    await client.query(`CREATE SCHEMA app_migrations; CREATE TABLE app_migrations.history(version text PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    await client.query(`INSERT INTO app_migrations.history SELECT v, 'm' FROM unnest($1::text[]) v`, [versions]);
  });
  await connected(urlFor(LIVE, 'club', 'cloud_admin'), async (client) => {
    await client.query('SET ROLE service_role');
    for (const [id, name] of [[ANA, 'Ana'], [BIA, 'Bia']]) await client.query('SELECT ensure_profile($1, $2)', [id, name]);
    await client.query('RESET ROLE');
    await client.query(`INSERT INTO games(id, title, duration_hours) SELECT gen_random_uuid(), 'Jogo sintético ' || n, n FROM generate_series(1, 200) n`);
    await client.query(`ALTER ROLE authenticated SET statement_timeout = '8s'; ALTER ROLE service_role IN DATABASE club SET search_path = public, extensions`);
  });
  await connected(LIVE_CATALOG, async (client) => {
    await client.query(`INSERT INTO cgdb.catalog_index(id, title) SELECT gen_random_uuid(), 'Jogo sintético ' || n FROM generate_series(1, 50) n;
      INSERT INTO cgdb.published_games(id, payload) SELECT id, jsonb_build_object('title', title) FROM cgdb.catalog_index;
      INSERT INTO cgdb.production_game_links(catalog_id, game_id, previous_game) SELECT id, gen_random_uuid(), '{}' FROM cgdb.catalog_index LIMIT 5`);
  });
  for (const url of [CLUB, CATALOG, OLDER]) await sql(urlFor(EMPTY, 'postgres'), `CREATE DATABASE ${new URL(url).pathname.slice(1)}`);
});
after(() => s3.close());

test('the club comes back in an empty cluster with the same roles, owners, grants, defaults, policies and rows', async () => {
  const report = await backUp('app', { BACKUP_DB_URL: LIVE_CLUB });
  assert.ok(s3.objects.has(report.key.replace('.dump.enc', '.access.json.enc')));
  const restore = await script('restore-r2-backup.mjs', ['--latest'], { RESTORE_DB_URL: CLUB });
  assert.equal(restore.code, 0, restore.output);
  assert.match(restore.output, /Sem login até você definir a senha .*: authenticator/);

  const [live, restored] = [await schemaWithGrants(LIVE_CLUB), await schemaWithGrants(CLUB)];
  assert.ok(live.filter((line) => /^(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES)/.test(line)).length > 300);
  assert.deepEqual(restored.filter((line) => !live.includes(line)), []);
  assert.deepEqual(live.filter((line) => !restored.includes(line)), []);
  assert.deepEqual(await roleDefinitions(EMPTY, APP_ROLES), await roleDefinitions(LIVE, APP_ROLES));
  const settings = `SELECT coalesce(r.rolname, 'all') AS role, s.setdatabase <> 0 AS here, s.setconfig FROM pg_db_role_setting s LEFT JOIN pg_roles r ON r.oid = s.setrole
    WHERE s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database())) AND coalesce(r.rolname, '') NOT LIKE 'catalog%' ORDER BY 1, 2`;
  assert.deepEqual(await sql(CLUB, settings), await sql(LIVE_CLUB, settings));
  assert.equal(await fingerprints(CLUB), await fingerprints(LIVE_CLUB));
  const wanted = await reach(LIVE_CLUB, APP_ROLES);
  assert.deepEqual(await reach(CLUB, APP_ROLES), wanted);
  console.log(JSON.stringify({ ...report.access, reach: wanted.length, tables: (await fingerprints(CLUB)).trim().split('\n').length }));
});

test('on the restored club each role reads and writes what it should, and nothing else', async () => {
  await connected(urlFor(EMPTY, 'club_restored', 'cloud_admin'), async (client) => {
    const refused = async (text: string) => {
      await client.query('SAVEPOINT s');
      await assert.rejects(client.query(text), { code: '42501' }, text);
      await client.query('ROLLBACK TO SAVEPOINT s');
    };
    const as = async (role: string, id?: string) => {
      await client.query('RESET ROLE');
      const claims = id ? JSON.stringify({ sub: id, sid: randomUUID(), role }) : '';
      await client.query(`SELECT set_config('pg_session_jwt.jwk', '{}', true), set_config('pg_session_jwt.session', $1, true)`, [claims]);
      await client.query(`SET LOCAL ROLE ${role}`);
    };
    await client.query('BEGIN');
    await as('authenticated', ANA);
    assert.equal((await client.query('SELECT session_assured() AS ok')).rows[0].ok, true);
    const { rows: [club] } = await client.query(`SELECT (create_club('Clube restaurado', 'clube-restaurado')).id`);
    assert.ok(club.id);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM clubs WHERE id = $1', [club.id])).rows[0].n, 1);
    assert.equal((await client.query(`UPDATE profiles SET bio = 'voltei' WHERE id = $1`, [ANA])).rowCount, 1);
    assert.equal((await client.query(`UPDATE profiles SET bio = 'invasão' WHERE id = $1`, [BIA])).rowCount, 0);
    await refused('SELECT * FROM private.deleted_accounts');
    await refused(`SELECT delete_user_account_data('${BIA}')`);
    await as('authenticated', BIA);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM club_memberships WHERE club_id = $1', [club.id])).rows[0].n, 0);
    await as('anon');
    await refused('SELECT * FROM private.deleted_accounts');
    await refused(`SELECT ensure_profile('${randomUUID()}', 'Visitante')`);
    await as('service_role');
    assert.equal((await client.query('SELECT count(*)::int AS n FROM profiles')).rows[0].n, 2);
    await client.query('ROLLBACK');
  });
});

test('access that drifted after the restore converges back, and running it again changes nothing', async () => {
  await sql(CLUB, `GRANT SELECT ON private.deleted_accounts TO anon; GRANT anon TO service_role; ALTER ROLE anon CREATEDB;
    REVOKE SELECT ON public.games FROM authenticated; GRANT UPDATE (bio) ON public.profiles TO anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA private GRANT SELECT ON TABLES TO anon; ALTER DATABASE club_restored RESET search_path`);
  assert.notDeepEqual(await reach(CLUB, APP_ROLES), await reach(LIVE_CLUB, APP_ROLES));
  const drifted = [await reach(CLUB, APP_ROLES), await roleDefinitions(EMPTY, APP_ROLES)];
  const preview = await script('restore-r2-backup.mjs', ['--latest', '--access-only'], { RESTORE_DB_URL: CLUB });
  assert.equal(preview.code, 0, preview.output);
  assert.match(preview.output, /O que mudaria no banco club_restored em [^\s@]+:\d+:\n[^]*Nada foi mudado/);
  const cautious = await script('restore-r2-backup.mjs', ['--latest', '--access-only', '--apply'], { RESTORE_DB_URL: CLUB });
  assert.equal(cautious.code, 1);
  assert.match(cautious.output, /participação de service_role em anon: a mais[^]*--change-roles/);
  assert.deepEqual([await reach(CLUB, APP_ROLES), await roleDefinitions(EMPTY, APP_ROLES)], drifted);
  const again = await script('restore-r2-backup.mjs', ['--latest', '--access-only', '--apply', '--change-roles'], { RESTORE_DB_URL: CLUB });
  assert.equal(again.code, 0, again.output);
  assert.deepEqual(await schemaWithGrants(CLUB), await schemaWithGrants(LIVE_CLUB));
  assert.deepEqual(await roleDefinitions(EMPTY, APP_ROLES), await roleDefinitions(LIVE, APP_ROLES));
  const settled = await script('restore-r2-backup.mjs', ['--latest', '--access-only', '--apply'], { RESTORE_DB_URL: CLUB });
  assert.match(settled.output, /Permissões refeitas \(0 mudanças\)/);
});

test('--access-only names who shares the owner role and which role is missing', async () => {
  const admin = urlFor(EMPTY, 'postgres', 'cloud_admin');
  await sql(admin, 'CREATE ROLE co_owner; GRANT neondb_owner TO co_owner; ALTER ROLE service_role RENAME TO service_role_away');
  try {
    const missing = await script('restore-r2-backup.mjs', ['--latest', '--access-only'], { RESTORE_DB_URL: CLUB });
    assert.equal(missing.code, 1);
    assert.match(missing.output, /Faltam papéis neste servidor: service_role\. /);
    await sql(admin, 'ALTER ROLE service_role_away RENAME TO service_role');
    const shared = await script('restore-r2-backup.mjs', ['--latest', '--access-only'], { RESTORE_DB_URL: CLUB });
    assert.equal(shared.code, 0, shared.output);
    assert.match(shared.output, /co_owner participa do papel dono do banco/);
  } finally {
    await sql(admin, `DROP ROLE co_owner; DO $$ BEGIN ALTER ROLE service_role_away RENAME TO service_role; EXCEPTION WHEN undefined_object THEN NULL; END $$`);
  }
});

test('a database whose objects or policies differ from the copy gets no grant at all', async () => {
  await sql(CLUB, `CREATE TABLE public.stray(id int); GRANT SELECT ON public.stray TO anon; ALTER TABLE public.games DISABLE ROW LEVEL SECURITY; REVOKE SELECT ON public.games FROM authenticated`);
  const refused = await script('restore-r2-backup.mjs', ['--latest', '--access-only', '--apply'], { RESTORE_DB_URL: CLUB });
  assert.equal(refused.code, 1);
  assert.match(refused.output, /TABLE public\.stray: não existia no banco copiado/);
  assert.match(refused.output, /RLS de public\.games: difere/);
  assert.equal((await sql(CLUB, `SELECT has_table_privilege('authenticated', 'public.games', 'SELECT') AS ok`))[0].ok, false);
  const accepted = await script('restore-r2-backup.mjs', ['--latest', '--access-only', '--apply', '--accept-differences'], { RESTORE_DB_URL: CLUB });
  assert.equal(accepted.code, 0, accepted.output);
  assert.equal((await sql(CLUB, `SELECT has_table_privilege('authenticated', 'public.games', 'SELECT') AS ok`))[0].ok, true);
});

test('a backup without the snapshot restores no grants and says so; a later snapshot gives them back', async () => {
  const snapshot = [...s3.objects.keys()].find((key) => key.startsWith('backups/postgres/') && key.endsWith('.access.json.enc'))!;
  const older = 'backups/postgres/2026-12-01/clube-20261201T040000Z.dump.enc';
  s3.objects.set(older, s3.objects.get(snapshot.replace('.access.json.enc', '.dump.enc'))!);
  const restore = await script('restore-r2-backup.mjs', ['--key', older], { RESTORE_DB_URL: OLDER });
  assert.equal(restore.code, 0, restore.output);
  assert.match(restore.output, /ATENÇÃO: este backup não traz o retrato das permissões/);
  const canRead = async () => (await sql(OLDER, `SELECT has_table_privilege('authenticated', 'public.games', 'SELECT') AS ok`))[0].ok;
  assert.equal(await canRead(), false);
  const access = await script('restore-r2-backup.mjs', ['--key', older, '--access-only', '--access-from', snapshot, '--apply'], { RESTORE_DB_URL: OLDER });
  assert.equal(access.code, 0, access.output);
  assert.equal(await canRead(), true);
  assert.deepEqual(await schemaWithGrants(OLDER), await schemaWithGrants(LIVE_CLUB));
});

test('the catalog comes back with its login role locked until it gets a password', async () => {
  await sql(urlFor(CATALOG_SERVER, 'catalog', 'cloud_admin'), 'CREATE ROLE catalog_backup LOGIN; GRANT pg_read_all_data TO catalog_backup');
  await backUp('catalog', { CATALOG_BACKUP_DB_URL: urlFor(CATALOG_SERVER, 'catalog', 'catalog_backup') });
  await sql(urlFor(EMPTY, 'postgres', 'cloud_admin'), 'CREATE ROLE newcomer; GRANT service_role TO newcomer');
  const everyRole = ['newcomer', ...APP_ROLES];
  const club = [await roleDefinitions(EMPTY, everyRole), await reach(CLUB, everyRole)];
  const restore = await script('restore-r2-backup.mjs', ['--source', 'catalog', '--latest'], { RESTORE_DB_URL: CATALOG });
  assert.equal(restore.code, 0, restore.output);
  assert.deepEqual([await roleDefinitions(EMPTY, everyRole), await reach(CLUB, everyRole)], club, 'the club on the same server keeps its access');
  assert.match(restore.output, /da plataforma[^]*participação de catalog_backup em pg_read_all_data/);
  assert.deepEqual(await schemaWithGrants(CATALOG), await schemaWithGrants(LIVE_CATALOG));
  assert.deepEqual(await roleDefinitions(EMPTY, CATALOG_ROLES), await roleDefinitions(CATALOG_SERVER, CATALOG_ROLES));
  assert.deepEqual(await reach(CATALOG, CATALOG_ROLES), await reach(LIVE_CATALOG, CATALOG_ROLES));
  assert.equal(await fingerprints(CATALOG), await fingerprints(LIVE_CATALOG));
  await assert.rejects(sql(urlFor(EMPTY, 'catalog_restored', 'catalog_web'), 'SELECT 1'), /not permitted to log in/);
  await sql(CATALOG, 'ALTER ROLE catalog_web LOGIN');
  await connected(urlFor(EMPTY, 'catalog_restored', 'catalog_web'), async (client) => {
    assert.equal((await client.query('SELECT count(*)::int AS n FROM published_games')).rows[0].n, 50);
    assert.equal((await client.query('SHOW statement_timeout')).rows[0].statement_timeout, '5s');
    await assert.rejects(client.query('DELETE FROM published_games'), { code: '42501' });
    await assert.rejects(client.query('SELECT * FROM catalog_versions'), { code: '42501' });
  });
});

test('pointing the restore at the live club changes nothing, not even its roles', async () => {
  await sql(urlFor(LIVE, 'postgres', 'cloud_admin'), `CREATE ROLE newcomer; GRANT service_role TO newcomer; ALTER ROLE anon SET statement_timeout = '3s'`);
  const everyRole = ['newcomer', ...APP_ROLES];
  const state = async () => [await roleDefinitions(LIVE, everyRole), await schemaWithGrants(LIVE_CLUB), await fingerprints(LIVE_CLUB)];
  const before = await state();
  for (const flags of [[], ['--change-roles', '--accept-differences', '--apply']]) {
    const restore = await script('restore-r2-backup.mjs', ['--latest', ...flags], { RESTORE_DB_URL: LIVE_CLUB });
    assert.equal(restore.code, 1);
    assert.match(restore.output, /não está vazio .*Nada foi mudado/);
  }
  assert.deepEqual(await state(), before);
});

test('each backup refuses the other database', async () => {
  const stored = s3.objects.size;
  for (const [source, env, message] of [
    ['app', { BACKUP_DB_URL: LIVE_CATALOG }, /não é o Neon clube-app/],
    ['catalog', { CATALOG_BACKUP_DB_URL: LIVE_CLUB }, /aponta para o banco do clube/],
  ] as const) {
    const result = await script('pg-backup-r2.mjs', [source], env);
    assert.equal(result.code, 1);
    assert.match(result.output, message);
  }
  assert.equal(s3.objects.size, stored);
});

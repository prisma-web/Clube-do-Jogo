import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';
import { startFakeS3 } from '../backup/fake-s3.mjs';
import { DB_URL } from './phase2-helpers';

const run = promisify(execFile);
const SECRET = 'a-backup-passphrase-of-at-least-32-characters';
const SOURCE = 'cdj_backup_source';
const TARGET = 'cdj_backup_target';
const urlFor = (database: string) => {
  const url = new URL(DB_URL);
  url.pathname = `/${database}`;
  return url.href;
};
const root = new pg.Client({ connectionString: DB_URL });
let s3: Awaited<ReturnType<typeof startFakeS3>>;

async function script(name: string, env: Record<string, string>, args: string[] = []) {
  try {
    const { stdout, stderr } = await run(process.execPath, [`scripts/backup/${name}`, ...args], {
      env: {
        PATH: process.env.PATH ?? '',
        HOME: process.env.HOME ?? '',
        MEDIA_S3_ENDPOINT: s3.endpoint,
        MEDIA_S3_ACCESS_KEY_ID: 'fake-key',
        MEDIA_S3_SECRET_ACCESS_KEY: 'fake-secret-value',
        MEDIA_PRIVATE_BUCKET: 'clubedojogo-private',
        BACKUP_ENCRYPTION_KEY: SECRET,
        ...env,
      },
    });
    return { code: 0, stdout, output: stdout + stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? 1, stdout: failed.stdout ?? '', output: `${failed.stdout ?? ''}${failed.stderr ?? ''}` };
  }
}

before(async () => {
  s3 = await startFakeS3('clubedojogo-private');
  await root.connect();
  for (const database of [SOURCE, TARGET]) await root.query(`DROP DATABASE IF EXISTS ${database}`);
  await root.query(`CREATE DATABASE ${SOURCE}`);
  await root.query(`CREATE DATABASE ${TARGET}`);
  const source = new pg.Client({ connectionString: urlFor(SOURCE) });
  await source.connect();
  await source.query(`CREATE TABLE game_notes(id int PRIMARY KEY, body text NOT NULL, image_key text, picture bytea)`);
  await source.query(`INSERT INTO game_notes SELECT n, 'anotação ' || n || ' ✓', CASE WHEN n % 2 = 0 THEN 'notes/x/' || n END, decode(md5(n::text), 'hex') FROM generate_series(1, 500) n`);
  await source.query(`CREATE VIEW long_notes AS SELECT id FROM game_notes WHERE length(body) > 12`);
  await source.query('CREATE TABLE public.profiles(id int); INSERT INTO public.profiles VALUES (1)');
  await source.query(`CREATE SCHEMA private; CREATE SCHEMA app_migrations;
    CREATE TABLE private.deleted_accounts(id int); CREATE FUNCTION private.assured_uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
    CREATE TABLE app_migrations.history(version text PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const versions = (await readdir('supabase/migrations')).map((file) => file.slice(0, 14));
  await source.query(`INSERT INTO app_migrations.history SELECT v, 'm' FROM unnest($1::text[]) v`, [versions]);
  await source.end();
  s3.objects.set('backups/postgres/2026-01-01/clube-20260101T040000Z.dump.enc', { body: Buffer.from('old'), headers: {} });
  s3.objects.set('notes/u/kept.webp', { body: Buffer.from('note'), headers: {} });
});
after(async () => {
  for (const database of [SOURCE, TARGET]) await root.query(`DROP DATABASE IF EXISTS ${database}`).catch(() => undefined);
  await root.end();
  await s3.close();
});

test('pg_dump, encrypt, upload and prune; then download, decrypt and pg_restore into an empty database', async () => {
  const backup = await script('pg-backup-r2.mjs', { BACKUP_DB_URL: urlFor(SOURCE), BACKUP_RETENTION_DAYS: '30' });
  assert.equal(backup.code, 0, backup.output);
  const report = JSON.parse(backup.stdout) as { key: string; pruned: string[]; sizes: Record<string, { encryptedBytes: number }>; database: { inStep: boolean } };
  assert.equal(report.database.inStep, true);
  assert.match(report.key, /^backups\/postgres\/\d{4}-\d{2}-\d{2}\/clube-\d{8}T\d{6}Z\.dump\.enc$/);
  assert.deepEqual(report.pruned, ['backups/postgres/2026-01-01/clube-20260101T040000Z.dump.enc']);
  assert.ok(s3.objects.has('notes/u/kept.webp'), 'pruning never leaves the backup prefix');
  const sealed = s3.objects.get(report.key)!.body;
  assert.equal(sealed.length, report.sizes[report.key].encryptedBytes);
  assert.equal(sealed.subarray(0, 8).toString(), 'CDJBAK01');
  assert.equal(sealed.includes(Buffer.from('PGDMP')), false, 'the dump never reaches the bucket in clear');
  assert.equal(sealed.includes(Buffer.from('anotação')), false);

  const restore = await script('restore-r2-backup.mjs', { RESTORE_DB_URL: urlFor(TARGET) }, ['--latest']);
  assert.equal(restore.code, 0, restore.output);
  const target = new pg.Client({ connectionString: urlFor(TARGET) });
  await target.connect();
  try {
    const { rows } = await target.query(
      `SELECT count(*)::int AS notes, count(image_key)::int AS keyed, sum(length(picture))::int AS bytes,
              (SELECT count(*)::int FROM long_notes) AS long_notes, max(body) FILTER (WHERE id = 7) AS seventh FROM game_notes`,
    );
    assert.deepEqual(rows[0], { notes: 500, keyed: 250, bytes: 8000, long_notes: 491, seventh: 'anotação 7 ✓' });
  } finally {
    await target.end();
  }
  for (const output of [backup.output, restore.output]) {
    assert.equal(output.includes(SECRET), false, 'the encryption key never shows up');
    assert.equal(output.includes('fake-secret-value'), false, 'the S3 secret never shows up');
    assert.equal(output.includes(DB_URL), false, 'the database URL never shows up');
  }
});

test('a tampered backup is refused before pg_restore touches the database', async () => {
  const key = [...s3.objects.keys()].find((name) => name.endsWith('.dump.enc'))!;
  const body = Buffer.from(s3.objects.get(key)!.body);
  body[body.length - 40] ^= 1;
  s3.objects.set(key, { body, headers: {} });
  await root.query(`DROP DATABASE ${TARGET}`);
  await root.query(`CREATE DATABASE ${TARGET}`);
  const restore = await script('restore-r2-backup.mjs', { RESTORE_DB_URL: urlFor(TARGET) }, ['--key', key]);
  assert.notEqual(restore.code, 0);
  assert.match(restore.output, /alterado ou a chave está errada/);
  const target = new pg.Client({ connectionString: urlFor(TARGET) });
  await target.connect();
  try {
    assert.equal((await target.query(`SELECT to_regclass('public.game_notes') AS table`)).rows[0].table, null);
  } finally {
    await target.end();
  }
});

test('the real identity query refuses the frozen Supabase, another database and one without history', async () => {
  const other = 'cdj_backup_other';
  await root.query(`DROP DATABASE IF EXISTS ${other}`);
  await root.query(`CREATE DATABASE ${other}`);
  const client = new pg.Client({ connectionString: urlFor(other) });
  await client.connect();
  const stored = s3.objects.size;
  const refused = async (message: RegExp) => {
    const backup = await script('pg-backup-r2.mjs', { BACKUP_DB_URL: urlFor(other) });
    assert.equal(backup.code, 1);
    assert.match(backup.output, message);
    assert.equal(s3.objects.size, stored);
  };
  try {
    await refused(/não é o Neon clube-app preparado/);
    await client.query(`CREATE SCHEMA private; CREATE TABLE private.deleted_accounts(id int);
      CREATE FUNCTION private.assured_uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid'`);
    await refused(/não tem app_migrations\.history/);
    await client.query('CREATE SCHEMA cutover');
    await refused(/Supabase congelado/);
  } finally {
    await client.end();
    await root.query(`DROP DATABASE ${other}`);
  }
});

test('a failing connection reports without leaking the database URL', async () => {
  const wrong = urlFor('cdj_missing_database');
  const backup = await script('pg-backup-r2.mjs', { BACKUP_DB_URL: wrong });
  assert.notEqual(backup.code, 0);
  assert.match(backup.output, /Backup falhou: psql saiu com/);
  assert.equal(backup.output.includes(wrong), false);
});

test('pg_dump and pg_restore log in with a password that never reaches their command line', async () => {
  const role = 'cdj_backup_auth';
  const password = 'p@ss:w\\ord/#?&é';
  const restored = 'cdj_backup_auth_target';
  const hbaFile = (await root.query('SHOW hba_file')).rows[0].hba_file as string;
  const hba = await readFile(hbaFile, 'utf8');
  const work = await mkdtemp(join(tmpdir(), 'cdj-pg-auth-'));
  const log = join(work, 'argv.log');
  const recorder = (binary: string) => `#!/bin/sh
{ printf 'argv:'; for arg in "$@"; do printf ' %s' "$arg"; done; printf '\\n'
  printf 'cmdline: %s\\n' "$(if [ -r /proc/$$/cmdline ]; then tr '\\000' ' ' < /proc/$$/cmdline; else ps -ww -o args= -p $$; fi)"
  printf 'PGPASSWORD=%s PGPASSFILE_MODE=%s\\n' "\${PGPASSWORD-unset}" "$(stat -c %a "$PGPASSFILE" 2>/dev/null || stat -f %Lp "$PGPASSFILE")"; } >> "$ARGV_LOG"
exec ${binary} "$@"
`;
  try {
    await writeFile(hbaFile, `local all ${role} scram-sha-256\n${hba}`);
    await root.query('SELECT pg_reload_conf()');
    await root.query(`DROP DATABASE IF EXISTS ${restored}`);
    await root.query(`DROP ROLE IF EXISTS ${role}`);
    await root.query(`SET password_encryption = 'scram-sha-256'`);
    await root.query(`CREATE ROLE ${role} LOGIN SUPERUSER PASSWORD ${root.escapeLiteral(password)}`);
    await root.query(`CREATE DATABASE ${restored} OWNER ${role}`);
    const authUrl = (database: string, secret?: string) => {
      const url = new URL(urlFor(database));
      url.username = role;
      if (secret) url.password = encodeURIComponent(secret);
      return url.href;
    };
    const anonymous = new pg.Client({ connectionString: authUrl(SOURCE) });
    await assert.rejects(anonymous.connect(), 'the role refuses a login without its password');
    await anonymous.end().catch(() => undefined);
    const wrong = new pg.Client({ connectionString: authUrl(SOURCE, 'not-the-password') });
    await assert.rejects(wrong.connect(), /password authentication failed/);
    await wrong.end().catch(() => undefined);

    for (const binary of ['pg_dump', 'pg_restore']) {
      await writeFile(join(work, binary), recorder(binary));
      await chmod(join(work, binary), 0o700);
    }
    const tools = { PG_DUMP: join(work, 'pg_dump'), PG_RESTORE: join(work, 'pg_restore'), ARGV_LOG: log, PGPASSWORD: password };
    const backup = await script('pg-backup-r2.mjs', { ...tools, BACKUP_DB_URL: authUrl(SOURCE, password) });
    assert.equal(backup.code, 0, backup.output);
    const { key } = JSON.parse(backup.stdout) as { key: string };
    const restore = await script('restore-r2-backup.mjs', { ...tools, RESTORE_DB_URL: authUrl(restored, password) }, ['--key', key]);
    assert.equal(restore.code, 0, restore.output);

    const calls = await readFile(log, 'utf8');
    assert.equal(calls.match(/^argv:/gm)?.length, 2, calls);
    assert.match(calls, /--file .*--dbname=postgresql:\/\/cdj_backup_auth@localhost/);
    assert.match(calls, /--exit-on-error \S+ --dbname=postgresql:\/\/cdj_backup_auth@localhost/);
    for (const leak of [password, encodeURIComponent(password), 'p@ss']) assert.equal(calls.includes(leak), false, `argv or env shows ${leak}`);
    assert.equal(calls.match(/PGPASSWORD=unset PGPASSFILE_MODE=600/g)?.length, 2, calls);
    for (const output of [backup.output, restore.output]) assert.equal(output.includes('p@ss'), false);

    const target = new pg.Client({ connectionString: authUrl(restored, password) });
    await target.connect();
    try {
      assert.equal((await target.query('SELECT count(*)::int AS notes FROM game_notes')).rows[0].notes, 500);
    } finally {
      await target.end();
    }
  } finally {
    await writeFile(hbaFile, hba);
    await root.query('SELECT pg_reload_conf()');
    await root.query(`DROP DATABASE IF EXISTS ${restored}`).catch(() => undefined);
    await root.query(`DROP ROLE IF EXISTS ${role}`).catch(() => undefined);
    await rm(work, { recursive: true, force: true });
  }
});

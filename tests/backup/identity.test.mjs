import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import { compareHistory, wrongDatabase } from "../../scripts/backup/identity.mjs";
import { accessKey } from "../../scripts/backup/retention.mjs";
import { startFakeS3 } from "./fake-s3.mjs";

const run = promisify(execFile);
const LIVE = { prepared: true, frozen: false, history: true };
const HOST = "ep-quiet-river-123456.sa-east-1.aws.neon.tech";
const DB_URL = `postgresql://backup_owner:s3cret-pw@${HOST}/neondb?sslmode=require`;
const ACCESS = {
  version: 1, roles: {}, memberships: {}, rowSecurity: {}, databaseSettings: {},
  objects: [{ kind: "SCHEMA", name: "public", column: "", owner: "@db", platform: false, acl: { "@db USAGE": false } }],
  defaults: [{ type: "TABLES", schema: "", owner: "@db", platform: false, builtin: true, acl: {} }],
};
const OLD_BACKUP = "backups/postgres/2026-01-01/clube-20260101T040000Z.dump.enc";
const repoVersions = (await readdir("supabase/migrations")).map((file) => file.slice(0, 14)).sort();
let work;
let s3;

before(async () => {
  work = await mkdtemp(join(tmpdir(), "cdj-identity-test-"));
  s3 = await startFakeS3("clubedojogo-private");
  await writeFile(join(work, "psql"), `#!/bin/sh
if [ -n "$FAKE_PSQL_ERROR" ]; then echo "$FAKE_PSQL_ERROR" >&2; exit 2; fi
case "$*" in
  *"-f -"*) cat > /dev/null; if [ -n "$FAKE_ACCESS_ERROR" ]; then echo "$FAKE_ACCESS_ERROR" >&2; exit 3; fi; printf '%s\\n' "$FAKE_ACCESS" ;;
  *"FROM public.profiles"*) echo "\${FAKE_MEMBERS:-t}" ;;
  *"SELECT version"*) printf '%s\\n' "$FAKE_VERSIONS" ;;
  *) printf '%s\\n' "$FAKE_FACTS" ;;
esac
`);
  await writeFile(join(work, "pg_dump"), `#!/bin/sh
echo ran >> "$DUMP_LOG"
while [ $# -gt 0 ]; do
  if [ "$1" = --file ]; then printf 'PGDMP fake %s' "$FAKE_CUT_DUMP" > "$2"; fi
  shift
done
`);
  await writeFile(join(work, "pg_restore"), `#!/bin/sh
for dump; do :; done
if grep -q cut "$dump"; then echo "pg_restore: error: could not read from input file: end of file" >&2; exit 1; fi
`);
  for (const tool of ["psql", "pg_dump", "pg_restore"]) await chmod(join(work, tool), 0o700);
});
after(async () => {
  await s3.close();
  await rm(work, { recursive: true, force: true });
});
beforeEach(async () => {
  s3.objects.clear();
  s3.objects.set(OLD_BACKUP, { body: Buffer.from("old"), headers: {} });
  await writeFile(join(work, "dump.log"), "");
});

async function backup(env = {}) {
  const options = {
    env: {
      PATH: process.env.PATH,
      HOME: work,
      PSQL: join(work, "psql"),
      PG_DUMP: join(work, "pg_dump"),
      PG_RESTORE: join(work, "pg_restore"),
      DUMP_LOG: join(work, "dump.log"),
      MEDIA_S3_ENDPOINT: s3.endpoint,
      MEDIA_S3_ACCESS_KEY_ID: "fake-key",
      MEDIA_S3_SECRET_ACCESS_KEY: "fake-secret-value",
      MEDIA_PRIVATE_BUCKET: "clubedojogo-private",
      BACKUP_ENCRYPTION_KEY: "a-backup-passphrase-of-at-least-32-characters",
      BACKUP_DB_URL: DB_URL,
      FAKE_FACTS: JSON.stringify(LIVE),
      FAKE_ACCESS: JSON.stringify(ACCESS),
      FAKE_VERSIONS: repoVersions.join("\n"),
      ...env,
    },
  };
  const result = await run(process.execPath, ["scripts/backup/pg-backup-r2.mjs"], options)
    .then(({ stdout, stderr }) => ({ code: 0, stdout, output: stdout + stderr }))
    .catch((error) => ({ code: error.code, stdout: error.stdout, output: error.stdout + error.stderr }));
  const dumped = (await readFile(join(work, "dump.log"), "utf8")) !== "";
  const uploaded = [...s3.objects.keys()].filter((key) => key !== OLD_BACKUP);
  return { ...result, dumped, uploaded };
}

test("only a prepared, writable database with history passes for the live one", () => {
  assert.equal(wrongDatabase(LIVE), null);
  assert.match(wrongDatabase({ ...LIVE, frozen: true }), /congelado/);
  assert.match(wrongDatabase({ ...LIVE, prepared: false }), /não é o Neon clube-app/);
  assert.match(wrongDatabase({ ...LIVE, history: false }), /app_migrations\.history/);
});

test("the history is in step only when it holds the same versions as the repo", () => {
  assert.deepEqual(compareHistory(["1", "2"], ["2", "1"]), { newestInDatabase: "2", newestInRepo: "2", recorded: 2, pending: [], unknown: [], inStep: true });
  assert.deepEqual(compareHistory(["1", "2"], ["1"]), { newestInDatabase: "1", newestInRepo: "2", recorded: 1, pending: ["2"], unknown: [], inStep: false });
  assert.deepEqual(compareHistory(["1"], ["1", "2"]), { newestInDatabase: "2", newestInRepo: "1", recorded: 2, pending: [], unknown: ["2"], inStep: false });
});

test("a live database is dumped and the log proves which one it was", async () => {
  const result = await backup();
  assert.equal(result.code, 0, result.output);
  const report = JSON.parse(result.stdout);
  assert.equal(report.database.newestInDatabase, repoVersions.at(-1));
  assert.equal(report.database.newestInRepo, repoVersions.at(-1));
  assert.equal(report.database.inStep, true);
  assert.equal(report.database.pooled, false);
  assert.deepEqual(result.uploaded, [report.key, accessKey(report.key)]);
  assert.deepEqual(report.pruned, [OLD_BACKUP]);
  for (const leak of [HOST, "ep-quiet-river", "backup_owner", "s3cret-pw"]) assert.equal(result.output.includes(leak), false, leak);
});

test("the log says when the URL goes through the pooler, without naming it", async () => {
  const result = await backup({ BACKUP_DB_URL: DB_URL.replace(".sa-east-1", "-pooler.sa-east-1") });
  assert.equal(result.code, 0, result.output);
  assert.equal(JSON.parse(result.stdout).database.pooled, true);
  assert.equal(result.output.includes("ep-quiet-river"), false);
});

test("a frozen, unprepared or history-less database fails before the dump", async () => {
  for (const [facts, message] of [
    [{ prepared: false, frozen: true, history: false }, /congelado/],
    [{ prepared: false, frozen: false, history: false }, /não é o Neon clube-app/],
    [{ prepared: true, frozen: false, history: false }, /app_migrations\.history/],
  ]) {
    const result = await backup({ FAKE_FACTS: JSON.stringify(facts) });
    assert.equal(result.code, 1);
    assert.match(result.output, message);
    assert.equal(result.dumped, false);
    assert.deepEqual(result.uploaded, []);
    assert.ok(s3.objects.has(OLD_BACKUP));
  }
});

test("an empty history fails before the dump", async () => {
  const result = await backup({ FAKE_VERSIONS: "" });
  assert.equal(result.code, 1);
  assert.match(result.output, /app_migrations\.history/);
  assert.equal(result.dumped, false);
});

test("a history out of step still saves the dump, prunes nothing and fails", async () => {
  const result = await backup({ FAKE_VERSIONS: repoVersions.slice(0, -1).join("\n") });
  assert.equal(result.code, 1);
  assert.equal(result.uploaded.length, 2);
  assert.ok(s3.objects.has(OLD_BACKUP));
  assert.match(result.output, new RegExp(`faltam no banco: ${repoVersions.at(-1)}`));
  assert.equal(JSON.parse(result.stdout).database.inStep, false);
});

test("a club without a single profile fails before the dump", async () => {
  const result = await backup({ FAKE_MEMBERS: "f" });
  assert.equal(result.code, 1);
  assert.match(result.output, /sem nenhum perfil/);
  assert.equal(result.dumped, false);
});

test("a snapshot the bucket refuses does not cost the dump", async () => {
  s3.refuse = /access\.json/;
  try {
    const result = await backup();
    assert.equal(result.code, 1);
    assert.match(result.output, /dump foi salvo sem o retrato das permissões/);
    assert.equal(result.uploaded.length, 1);
    assert.match(result.uploaded[0], /\.dump\.enc$/);
    assert.ok(s3.objects.has(OLD_BACKUP));
  } finally {
    s3.refuse = null;
  }
});

test("a cut dump is not uploaded", async () => {
  const result = await backup({ FAKE_CUT_DUMP: "cut" });
  assert.equal(result.code, 1);
  assert.match(result.output, /end of file/);
  assert.deepEqual(result.uploaded, []);
});

test("without the access snapshot the dump is still saved, nothing is pruned and the run fails", async () => {
  for (const broken of [{ FAKE_ACCESS_ERROR: "permission denied" }, { FAKE_ACCESS: "{}" }]) {
    const before = s3.objects.size;
    const result = await backup(broken);
    assert.equal(result.code, 1);
    assert.match(result.output, /dump foi salvo sem o retrato das permissões/);
    assert.equal(s3.objects.size, before + 1);
    assert.ok(s3.objects.has(OLD_BACKUP));
    s3.objects.delete(result.uploaded[0]);
  }
});

test("a failed connection does not name the host, its address or the user", async () => {
  const result = await backup({
    FAKE_PSQL_ERROR: `psql: error: connection to server at "${HOST}" (203.0.113.7), port 5432 failed: FATAL:  password authentication failed for user "backup_owner"\nconnection to server at "${HOST}" (2001:db8::7), port 5432 failed: ERROR:  Endpoint ID is ep-quiet-river-123456`,
  });
  assert.equal(result.code, 1);
  assert.match(result.output, /password authentication failed/);
  assert.equal(result.dumped, false);
  for (const leak of [HOST, "ep-quiet-river", "203.0.113.7", "2001:db8::7", "backup_owner", "s3cret-pw"]) assert.equal(result.output.includes(leak), false, leak);
});

test("a missing setting fails instead of ending green", async () => {
  for (const name of ["BACKUP_DB_URL", "BACKUP_ENCRYPTION_KEY", "MEDIA_S3_ENDPOINT", "MEDIA_PRIVATE_BUCKET"]) {
    const result = await backup({ [name]: "" });
    assert.equal(result.code, 1, name);
    assert.match(result.output, new RegExp(name));
    assert.equal(result.dumped, false);
  }
});

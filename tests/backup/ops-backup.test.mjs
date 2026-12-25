import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import { cloudflareAccount } from "../../scripts/backup/d1.mjs";
import { startFakeS3 } from "./fake-s3.mjs";

const run = promisify(execFile);
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const TOKEN = "fake-read-only-token";
const NAME = "clube-do-jogo-ops";
const TRICKY = "it's; a \"quote\"\nand ünïcode 🎮 -- not a comment";
const SEED = `
INSERT INTO auth_identities (user_id, google_sub, email_norm, display_name, created_at, legacy_link_allowed)
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300) SELECT 'user-' || i, 'sub-' || i, 'member' || i || '@example.test', CASE WHEN i % 2 THEN 'Membro ' || i END, '2026-12-01T00:00:00Z', i % 2 FROM n;
UPDATE auth_identities SET display_name = 'it''s; a "quote"' || char(10) || 'and ünïcode 🎮 -- not a comment' WHERE user_id = 'user-1';
INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at, created_at) SELECT 'session-' || user_id, user_id, 'hash-' || user_id, '2027-01-01T00:00:00Z', created_at FROM auth_identities;
INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at, updated_at) SELECT 'push-' || user_id, user_id, 'https://push.example.test/' || user_id, 'key', 'auth', 1766543210123, 1766543210123 FROM auth_identities LIMIT 40;
INSERT INTO push_outbox (id, event_key, channel, user_id, target_id, payload_json, next_attempt_at, created_at, updated_at) SELECT 'out-' || id, 'event', 'web', user_id, id, '{"title":"Olá; tudo bem?"}', 1766543210123, 1766543210123, 1766543210123 FROM push_subscriptions;
`;
let work;
let live;
let s3;
let api;
let change;

const wrangler = (state, ...args) =>
  run(resolve("node_modules/.bin/wrangler"), ["d1", ...args, "--local", "--persist-to", state], {
    cwd: "apps/cf-api",
    env: { PATH: process.env.PATH, HOME: work, CI: "1", WRANGLER_SEND_METRICS: "false" },
    maxBuffer: 16 * 1024 * 1024,
  });

async function open(state) {
  const dir = join(state, "v3", "d1", "miniflare-D1DatabaseObject");
  const file = (await readdir(dir)).find((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite");
  return new DatabaseSync(join(dir, file), { readOnly: true });
}

function contents(db) {
  const schema = db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY type, name").all();
  const tables = schema.filter((object) => object.type === "table").map((object) => object.name);
  return { schema, rows: Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()])) };
}

before(async () => {
  work = await mkdtemp(join(tmpdir(), "cdj-ops-backup-"));
  await writeFile(join(work, "seed.sql"), SEED);
  await wrangler(join(work, "live"), "migrations", "apply", "OPS_DB");
  await wrangler(join(work, "live"), "execute", "OPS_DB", "--file", join(work, "seed.sql"));
  live = await open(join(work, "live"));
  s3 = await startFakeS3("clubedojogo-private");
  api = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const url = new URL(request.url, "http://fake");
    const send = (status, result) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ success: status === 200, result, errors: status === 200 ? [] : [{ code: 10000 }] }));
    if (request.headers.authorization !== `Bearer ${TOKEN}`) return send(403, null);
    if (request.method === "GET") return send(200, [{ name: NAME, uuid: "ops-id" }, { name: `${NAME}-old`, uuid: "old-id" }].filter(({ name }) => name.includes(url.searchParams.get("name")) && !change.noDatabase));
    assert.equal(url.pathname, `/accounts/${ACCOUNT}/d1/database/ops-id/query`);
    return send(200, change.results(JSON.parse(body).sql.split(";\n").map((sql) => ({ success: true, results: live.prepare(sql).all() }))));
  });
  await new Promise((done) => api.listen(0, "127.0.0.1", done));
});
after(async () => {
  live?.close();
  await s3?.close();
  await new Promise((done) => (api ? api.close(done) : done()));
  await rm(work, { recursive: true, force: true });
});
beforeEach(() => {
  change = { results: (results) => results };
  s3.objects.clear();
});

async function script(name, args = [], env = {}) {
  const options = {
    env: {
      PATH: process.env.PATH, HOME: work, NODE_NO_WARNINGS: "1",
      MEDIA_S3_ENDPOINT: s3.endpoint, MEDIA_S3_ACCESS_KEY_ID: "fake-key", MEDIA_S3_SECRET_ACCESS_KEY: "fake-secret-value", MEDIA_PRIVATE_BUCKET: "clubedojogo-private",
      BACKUP_ENCRYPTION_KEY: "a-backup-passphrase-of-at-least-32-characters", OPS_DB_BACKUP_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
      CLOUDFLARE_API_BASE_URL: `http://127.0.0.1:${api.address().port}`, ...env,
    },
  };
  return run(process.execPath, [`scripts/backup/${name}`, ...args], options)
    .then(({ stdout, stderr }) => ({ code: 0, stdout, output: stdout + stderr }))
    .catch((error) => ({ code: error.code, stdout: error.stdout, output: error.stdout + error.stderr }));
}

test("OPS_DB is copied, encrypted and restored into an empty local D1 with the same schema and rows", async () => {
  const backup = await script("ops-backup-r2.mjs");
  assert.equal(backup.code, 0, backup.output);
  const report = JSON.parse(backup.stdout);
  assert.match(report.key, /^backups\/ops\/\d{4}-\d{2}-\d{2}\/ops-\d{8}T\d{6}Z\.sql\.enc$/);
  assert.equal(report.database.inStep, true);
  assert.equal(report.tables, 13);
  assert.equal(backup.stdout.includes("auth_identities"), false);
  for (const leak of ["example.test", "hash-user", TOKEN, ACCOUNT]) assert.equal(backup.output.includes(leak), false, leak);
  assert.equal(s3.objects.get(report.key).body.includes("example.test"), false);

  const out = join(work, "ops.sql");
  const opened = await script("restore-r2-backup.mjs", ["--source", "ops", "--latest", "--out", out]);
  assert.equal(opened.code, 0, opened.output);
  await wrangler(join(work, "restored"), "execute", "OPS_DB", "--file", out);
  const restored = await open(join(work, "restored"));
  try {
    const [before, now] = [contents(live), contents(restored)];
    assert.deepEqual(now, before);
    assert.deepEqual([now.rows.auth_identities.length, now.rows.auth_sessions.length, now.rows.push_outbox.length], [300, 300, 40]);
    assert.equal(now.rows.auth_identities[0].display_name, TRICKY);
    assert.deepEqual(restored.prepare("PRAGMA foreign_key_check").all(), []);
    assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  } finally {
    restored.close();
  }
});

test("a cut, empty or foreign D1 copy is never uploaded", async () => {
  const cut = (results) => {
    const rows = results.find((result) => result.results.length === 300);
    if (rows) rows.results = rows.results.slice(0, 299);
    return results;
  };
  const changedSchema = (results) => {
    if (results.length > 20) results[0].results = [...results[0].results, { type: "table", name: "late", sql: "CREATE TABLE late(id)" }];
    return results;
  };
  const noIdentities = (results) => {
    const index = results.findIndex((result) => result.results.length === 300 && String(result.results[0].c0).startsWith("'user-"));
    if (index > 0) {
      results[index].results = [];
      results[index - 1].results = [{ total: 0 }];
    }
    return results;
  };
  for (const [alter, message] of [
    [{ results: cut }, /veio cortada: 299 de 300/],
    [{ results: (results) => results.slice(0, -1) }, /menos consultas/],
    [{ results: (results) => results.map((result) => ({ ...result, results: result.results.filter((row) => row.name !== "auth_identities") })) }, /não é o OPS_DB/],
    [{ results: changedSchema }, /schema do D1 mudou/],
    [{ results: noIdentities }, /auth_identities está vazia/],
    [{ results: (results) => results, noDatabase: true }, /0 bancos D1/],
  ]) {
    change = alter;
    const result = await script("ops-backup-r2.mjs");
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, message);
    assert.equal(s3.objects.size, 0);
  }
});

test("a missing or refused token fails and names only the setting", async () => {
  const missing = await script("ops-backup-r2.mjs", [], { OPS_DB_BACKUP_TOKEN: "" });
  assert.equal(missing.code, 1);
  assert.match(missing.output, /Defina OPS_DB_BACKUP_TOKEN/);
  const refused = await script("ops-backup-r2.mjs", [], { OPS_DB_BACKUP_TOKEN: "revoked-token" });
  assert.equal(refused.code, 1);
  assert.match(refused.output, /HTTP 403 código 10000/);
  assert.equal(refused.output.includes("revoked-token"), false);
});

test("the account comes from the R2 endpoint unless it is set", () => {
  assert.equal(cloudflareAccount({ MEDIA_S3_ENDPOINT: `https://${ACCOUNT}.r2.cloudflarestorage.com` }), ACCOUNT);
  assert.throws(() => cloudflareAccount({ MEDIA_S3_ENDPOINT: "https://media.example.test" }), /CLOUDFLARE_ACCOUNT_ID/);
});

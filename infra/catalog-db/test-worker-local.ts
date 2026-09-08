import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import pg from "pg";

// Fixed loopback target; this test cannot accidentally use a linked production DSN.
const base = "postgresql://clube_local:local-development-only@127.0.0.1:55482/";
const name = `catalog_worker_test_${Date.now()}`;
const admin = new pg.Client({ connectionString: base + "catalog" });
await admin.connect();
await admin.query(`CREATE DATABASE "${name}"`);
const db = new pg.Client({ connectionString: base + name });
await db.connect();
const env = {
  ...process.env,
  CATALOG_DATABASE_URL: base + name,
  CATALOG_ALLOW_FULL_CATALOG: "true",
  APP_DATABASE_URL: "must-not-reach-child",
  SUPABASE_SERVICE_ROLE_KEY: "must-not-reach-child",
  PATH: resolve("tests/fixtures/catalog-cli") + ":" + process.env.PATH,
};
const run = (args: string[], script: "cli" | "index-admin" = "cli") => {
  const child = spawn(
    process.execPath,
    [
      "--experimental-strip-types",
      resolve(`apps/catalog-worker/src/${script}.ts`),
      ...args,
    ],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  const done = new Promise<{ code: number | null; output: string }>(
    (resolve, reject) => {
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, output }));
    },
  );
  return { child, done };
};
try {
  assert.equal((await run(["migrate"]).done).code, 0);
  assert.equal(
    (await run(["add", "Worker boundary fixture", "50"], "index-admin").done)
      .code,
    0,
  );
  assert.notEqual(
    (await run(["add", "Worker boundary fixture"], "index-admin").done).code,
    0,
  );
  const id = (await db.query("SELECT id FROM catalog_index")).rows[0].id;
  assert.equal(
    (await run(["prioritize", id, "80", "60"], "index-admin").done).code,
    0,
  );
  assert.equal(
    Number(
      (await db.query("SELECT popularity FROM catalog_index WHERE id=$1", [id]))
        .rows[0].popularity,
    ),
    60,
  );
  await db.query("SET ROLE catalog_researcher");
  for (const sql of [
    "SELECT * FROM published_games",
    "INSERT INTO catalog_index(id,title) VALUES(gen_random_uuid(),'forbidden')",
    "SELECT * FROM media_manifests",
  ])
    await assert.rejects(db.query(sql), { code: "42501" });
  await db.query("RESET ROLE");
  await db.query("SET ROLE catalog_app");
  await db.query("SELECT payload FROM published_games");
  await db.query("UPDATE catalog_index SET demand=demand+1 WHERE id=$1", [id]);
  await db.query(
    "INSERT INTO catalog_jobs(game_id) VALUES($1) ON CONFLICT(game_id) DO NOTHING",
    [id],
  );
  for (const sql of [
    "SELECT * FROM catalog_candidates",
    "UPDATE catalog_index SET priority=999",
    "UPDATE published_games SET revision=999",
  ])
    await assert.rejects(db.query(sql), { code: "42501" });
  await db.query("RESET ROLE");
  const worker = run(["run", "1"]);
  let leased = false;
  for (let n = 0; n < 100; n++) {
    const row = (
      await db.query(
        "SELECT state,lease_owner FROM catalog_jobs WHERE game_id=$1",
        [id],
      )
    ).rows[0];
    if (row.state === "researching" && row.lease_owner) {
      leased = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(leased, "Worker must claim before interruption");
  assert.notEqual(
    (await run(["refresh", id], "index-admin").done).code,
    0,
    "Operator must not take over a live lease",
  );
  worker.child.kill("SIGTERM");
  const result = await worker.done;
  assert.equal(result.code, 0, result.output);
  const job = (
    await db.query("SELECT * FROM catalog_jobs WHERE game_id=$1", [id])
  ).rows[0];
  assert.equal(job.state, "retryable_failure");
  assert.equal(job.lease_owner, null);
  assert.equal(job.lease_until, null);
  assert.equal(job.attempts, 1);
  assert.equal(
    (await db.query("SELECT count(*)::int n FROM published_games")).rows[0].n,
    0,
  );
  assert.ok(new Date(job.available_at).getTime() <= Date.now());
  assert.equal((await run(["refresh", id], "index-admin").done).code, 0);
  assert.equal(
    (await db.query("SELECT state FROM catalog_jobs WHERE game_id=$1", [id]))
      .rows[0].state,
    "queued",
  );
  assert.equal(
    (
      await run(["add", "Capacity boundary fixture", "1000"], "index-admin")
        .done
    ).code,
    0,
  );
  assert.equal(
    (await run(["run", "1"]).done).code,
    75,
    "Capacity exhaustion must signal daemon-wide backoff",
  );
  console.log(
    JSON.stringify({
      event: "worker_recovery_verified",
      database: name,
      publicationDenied: true,
      interruptedLeaseReleased: true,
      providerRequests: 0,
    }),
  );
} finally {
  await db.end();
  await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.end();
}

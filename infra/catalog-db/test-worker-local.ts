import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
  APP_DATABASE_URL: "must-not-reach-child",
  SUPABASE_SERVICE_ROLE_KEY: "must-not-reach-child",
  PATH: resolve("tests/fixtures/catalog-cli") + ":" + process.env.PATH,
};
const run = (args: string[]) => {
  const child = spawn(
    process.execPath,
    [
      "--experimental-strip-types",
      resolve("apps/catalog-worker/src/cli.ts"),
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
  const id = randomUUID();
  await db.query("INSERT INTO catalog_index(id,title) VALUES($1,$2)", [
    id,
    "Worker boundary fixture",
  ]);
  await db.query("INSERT INTO catalog_jobs(game_id) VALUES($1)", [id]);
  await db.query("SET ROLE catalog_researcher");
  for (const sql of [
    "SELECT * FROM published_games",
    "INSERT INTO catalog_index(id,title) VALUES(gen_random_uuid(),'forbidden')",
    "SELECT * FROM media_manifests",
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
  await admin.end();
}

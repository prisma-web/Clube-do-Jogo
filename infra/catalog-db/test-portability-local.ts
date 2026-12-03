import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
const base = "postgresql://clube_local:local-development-only@127.0.0.1:55482/";
const source = new pg.Client({ connectionString: base + "catalog" });
await source.connect();
const name = `catalog_portable_test_${Date.now()}`;
const file = resolve(`.local/backups/${name}.jsonl.gz`);
await mkdir(resolve(".local/backups"), { recursive: true });
async function run(script: string, args: string[], database: string) {
  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", resolve(script), ...args],
    {
      env: { ...process.env, CATALOG_DATABASE_URL: base + database },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(Error(output)),
    );
  });
}
let target: pg.Client | undefined;
try {
  const busy = await source.query(
    "SELECT 1 FROM catalog_jobs WHERE state IN ('researching','reviewing','candidate_ready') LIMIT 1",
  );
  assert.equal(
    busy.rowCount,
    0,
    "Pause researchers for a deterministic portability comparison",
  );
  await source.query(`CREATE DATABASE "${name}"`);
  await run("apps/catalog-worker/src/cli.ts", ["migrate"], name);
  await run(
    "apps/catalog-worker/src/portable-snapshot.ts",
    ["export", file],
    "catalog",
  );
  await run(
    "apps/catalog-worker/src/portable-snapshot.ts",
    ["import", file],
    name,
  );
  target = new pg.Client({ connectionString: base + name });
  await target.connect();
  const tables = [
    "catalog_index",
    "external_game_ids",
    "catalog_jobs",
    "catalog_candidates",
    "published_games",
    "catalog_versions",
    "media_manifests",
    "catalog_audit_events",
    "catalog_suggestions",
    "catalog_cohorts",
    "catalog_cohort_games",
    "catalog_editorial_records",
    "game_names",
    "game_releases",
    "catalog_companies",
    "game_company_roles",
    "game_relations",
    "game_classifications",
    "duration_estimates",
    "field_assertions",
    "media_assets",
    "video_embeds",
    "source_fetches",
    "agent_runs",
    "catalog_events",
  ];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const original = (
      await source.query(
        `SELECT to_jsonb(t) AS record FROM ${table} t ORDER BY to_jsonb(t)::text`,
      )
    ).rows;
    const restored = (
      await target.query(
        `SELECT to_jsonb(t) AS record FROM ${table} t ORDER BY to_jsonb(t)::text`,
      )
    ).rows;
    assert.deepEqual(
      restored,
      original,
      `${table}: every value must survive transport`,
    );
    counts[table] = original.length;
  }
  await assert.rejects(
    run("apps/catalog-worker/src/portable-snapshot.ts", ["import", file], name),
    /Target must be empty/,
  );
  console.log(
    JSON.stringify({
      event: "portable_restore_verified",
      database: name,
      file,
      counts,
      overwriteRejected: true,
    }),
  );
} finally {
  await target?.end();
  await source.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await source.end();
  await rm(file, { force: true });
}

import pg from "pg";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const dsn =
  "postgresql://clube_local:local-development-only@127.0.0.1:55482/catalog";
const db = new pg.Client({ connectionString: dsn });
await db.connect();
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const directory = resolve(".local/backups");
await mkdir(directory, { recursive: true });
const dump = resolve(directory, `catalog-${stamp}.dump`);
const restored = `catalog_restore_${Date.now()}`;
const env = {
  ...process.env,
  PGHOST: "127.0.0.1",
  PGPORT: "55482",
  PGUSER: "clube_local",
  PGPASSWORD: "local-development-only",
};
async function run(args: string[], output?: string, input?: string) {
  const child = spawn(
    "docker",
    ["exec", "-i", "clube-public-local-database-1", ...args],
    { env, stdio: ["pipe", "pipe", "pipe"] },
  );
  let error = "";
  child.stderr.on("data", (c) => (error += c));
  const exit = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(Error(error)),
    );
  });
  const streams: Promise<unknown>[] = [];
  if (output)
    streams.push(
      pipeline(child.stdout, createWriteStream(output, { mode: 0o600 })),
    );
  else child.stdout.resume();
  if (input) streams.push(pipeline(createReadStream(input), child.stdin));
  else child.stdin.end();
  await Promise.all([exit, ...streams]);
}
const tables = [
  "catalog_index",
  "external_game_ids",
  "catalog_jobs",
  "catalog_candidates",
  "published_games",
  "catalog_versions",
  "media_manifests",
  "catalog_suggestions",
  "catalog_audit_events",
];
async function counts(client: pg.Client) {
  const result: Record<string, string> = {};
  for (const table of tables)
    result[table] = (
      await client.query(`SELECT count(*)::text AS n FROM ${table}`)
    ).rows[0].n;
  return result;
}
try {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const snapshot = (await db.query("SELECT pg_export_snapshot() AS id")).rows[0]
    .id;
  const before = await counts(db);
  await run(
    [
      "pg_dump",
      "-U",
      "clube_local",
      "--format=custom",
      "--no-owner",
      "--no-acl",
      `--snapshot=${snapshot}`,
      "catalog",
    ],
    dump,
  );
  const rows = (
    await db.query(
      "SELECT p.payload,v.evidence,v.candidate_id FROM published_games p JOIN catalog_versions v ON v.game_id=p.id AND v.revision=p.revision ORDER BY p.id",
    )
  ).rows;
  await writeFile(
    resolve(directory, `catalog-${stamp}.jsonl`),
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
    { mode: 0o600 },
  );
  await db.query("COMMIT");
  await db.query(`CREATE DATABASE "${restored}"`);
  await run(
    [
      "pg_restore",
      "-U",
      "clube_local",
      "--no-owner",
      "--no-acl",
      "--exit-on-error",
      "--dbname",
      restored,
    ],
    undefined,
    dump,
  );
  const copy = new pg.Client({
    connectionString: dsn.replace("/catalog", `/${restored}`),
  });
  await copy.connect();
  try {
    assert.deepEqual(await counts(copy), before);
    const after = (
      await copy.query(
        "SELECT p.payload,v.evidence,v.candidate_id FROM published_games p JOIN catalog_versions v ON v.game_id=p.id AND v.revision=p.revision ORDER BY p.id",
      )
    ).rows;
    assert.deepEqual(after, rows);
  } finally {
    await copy.end();
  }
  console.log(
    JSON.stringify({
      event: "restore_verified",
      dump,
      restored,
      counts: before,
    }),
  );
} finally {
  await db.end();
}

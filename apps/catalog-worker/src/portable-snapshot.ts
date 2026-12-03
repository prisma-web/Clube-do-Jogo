import { createReadStream, createWriteStream } from "node:fs";
import { createGzip, createGunzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { database } from "./db.ts";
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
] as const;
const [command, file] = process.argv.slice(2);
if (!file || !["export", "import"].includes(command))
  throw Error("Usage: portable-snapshot.ts export|import FILE.jsonl.gz");
const db = database();
const client = await db.connect();
try {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  if (command === "export") {
    async function* records() {
      yield JSON.stringify({ format: "clube-catalog", version: 3 }) + "\n";
      for (const table of tables) {
        await client.query(
          `DECLARE snapshot_rows NO SCROLL CURSOR FOR SELECT to_jsonb(t)::text AS record FROM ${table} t`,
        );
        for (;;) {
          const { rows } = await client.query(
            "FETCH FORWARD 100 FROM snapshot_rows",
          );
          for (const row of rows)
            yield JSON.stringify({ table, rowJson: row.record }) + "\n";
          if (rows.length < 100) break;
        }
        await client.query("CLOSE snapshot_rows");
      }
    }
    await pipeline(
      Readable.from(records()),
      createGzip(),
      createWriteStream(file, { flags: "wx", mode: 0o600 }),
    );
  } else {
    for (const table of tables) {
      await client.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
      if ((await client.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount)
        throw Error(`Target must be empty: ${table}`);
    }
    const input = createReadStream(file);
    const gzip = createGunzip();
    input.on("error", (error) => gzip.destroy(error));
    input.pipe(gzip);
    let header = false;
    let version = 0;
    let lastTable = -1;
    const tableColumns = new Map<string, Set<string>>();
    let count = 0;
    for await (const line of createInterface({
      input: gzip,
      crlfDelay: Infinity,
    })) {
      if (line.length > 2_000_000) throw Error("Snapshot record exceeds limit");
      const record = JSON.parse(line);
      if (!header) {
        if (
          record.format !== "clube-catalog" ||
          ![1, 2, 3].includes(record.version)
        )
          throw Error("Unsupported snapshot");
        version = record.version;
        header = true;
        continue;
      }
      const index = tables.indexOf(record.table);
      if (index < lastTable || index < 0)
        throw Error("Invalid snapshot table/order");
      lastTable = index;
      const row = version >= 2 ? record.rowJson : JSON.stringify(record.row);
      if (typeof row !== "string" || !row.trimStart().startsWith("{"))
        throw Error("Invalid snapshot record");
      const table = tables[index];
      let columns = tableColumns.get(table);
      if (!columns) {
        const result = await client.query<{ column_name: string }>(
          "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1",
          [table],
        );
        columns = new Set(result.rows.map((column) => column.column_name));
        tableColumns.set(table, columns);
      }
      const present = Object.keys(JSON.parse(row))
        .filter((key) => columns.has(key))
        .map((key) => `"${key}"`)
        .join(",");
      if (!present) throw Error("Invalid snapshot record");
      await client.query(
        `INSERT INTO ${table} (${present}) SELECT ${present} FROM jsonb_populate_record(NULL::${table},$1)`,
        [row],
      );
      count++;
    }
    if (!header) throw Error("Empty snapshot");
    await client.query(
      "UPDATE catalog_jobs SET state='queued',lease_owner=NULL,lease_until=NULL,available_at=now() WHERE state IN ('researching','candidate_ready','reviewing')",
    );
    console.log(JSON.stringify({ event: "snapshot_imported", records: count }));
  }
  await client.query("COMMIT");
  console.log(JSON.stringify({ event: `snapshot_${command}_complete`, file }));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await db.end();
}

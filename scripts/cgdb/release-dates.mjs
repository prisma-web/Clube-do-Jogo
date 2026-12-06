#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { projectRecord } from "../../apps/web/src/lib/file-catalog.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    dir: { type: "string", default: resolve(root, ".local/catalog-mvp") },
  },
});
const connectionString = process.env.CGDB_DATABASE_URL;
if (!connectionString) throw new Error("Defina CGDB_DATABASE_URL (conexão de quem carrega; nunca a do app).");

const catalog = JSON.parse(await readFile(resolve(args.dir, "catalog.json"), "utf8"));
const dates = catalog.games.flatMap((record) => {
  const release_date = projectRecord(record)?.release_date;
  return release_date ? [{ id: record.id, release_date }] : [];
});

const client = new pg.Client({ connectionString, application_name: "cgdb-release-dates" });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SET LOCAL search_path = pg_catalog");
  await client.query("SET LOCAL statement_timeout = '120s'");
  await client.query("SET LOCAL lock_timeout = '5s'");
  const catalogGames = await client.query(
    `UPDATE cgdb.published_games p SET payload = p.payload || jsonb_build_object('release_date', r.release_date)
     FROM jsonb_to_recordset($1::jsonb) AS r(id uuid, release_date text)
     WHERE p.id = r.id AND p.payload->>'release_year' = left(r.release_date, 4)
       AND p.payload->>'release_date' IS DISTINCT FROM r.release_date`,
    [JSON.stringify(dates)],
  );
  const games = await client.query(
    `UPDATE public.games g SET release_date = p.payload->>'release_date'
     FROM public.catalog_game_links l JOIN cgdb.published_games p ON p.id = l.catalog_id
     WHERE g.id = l.game_id AND g.custom_club_id IS NULL
       AND g.release_year::text = left(p.payload->>'release_date', 4)
       AND g.release_date IS DISTINCT FROM p.payload->>'release_date'`,
  );
  const { rows: [after] } = await client.query(
    `SELECT count(*)::int AS listed, count(payload->>'release_date')::int AS "withDate",
            count(*) FILTER (WHERE payload->>'release_date' IS NULL AND payload->>'release_year' IS NOT NULL)::int AS "yearOnly"
     FROM cgdb.published_games WHERE listed`,
  );
  await client.query(args.execute ? "COMMIT" : "ROLLBACK");
  console.log(JSON.stringify({
    mode: args.execute ? "execute" : "dry-run",
    datesInCatalog: dates.length,
    updated: { catalog: catalogGames.rowCount, games: games.rowCount },
    after,
  }, null, 2));
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}

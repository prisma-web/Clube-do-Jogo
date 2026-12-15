#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { catalogMediaPublicUrl } from "../../apps/web/src/lib/media-config.ts";
import { CGDB_SCHEMA, assertCatalogSchema, buildRelease, catalogMediaBase, chunks } from "./release.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    dir: { type: "string", default: resolve(root, ".local/catalog-mvp") },
    manifest: { type: "string" },
    "media-url": { type: "string" },
    schema: { type: "string", default: CGDB_SCHEMA },
    "allow-media-base-mismatch": { type: "boolean", default: false },
    "allow-http-media": { type: "boolean", default: false },
  },
});

const schema = assertCatalogSchema(args.schema);
const connectionString = process.env.CGDB_DATABASE_URL;
if (!connectionString) throw new Error("Defina CGDB_DATABASE_URL (conexão de quem carrega; nunca a do app).");
const mediaBase = catalogMediaBase(args["media-url"] || catalogMediaPublicUrl(process.env), {
  allowHttp: args["allow-http-media"],
});
const manifestPath = args.manifest || resolve(args.dir, "media-publish", "manifest.json");
const catalog = JSON.parse(await readFile(resolve(args.dir, "catalog.json"), "utf8"));
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

const release = buildRelease({ games: catalog.games, manifest, mediaBase });
const report = {
  mode: args.execute ? "execute" : "dry-run",
  schema,
  mediaBase,
  manifestBase: manifest.publicBase ?? null,
  ...release.stats,
  skipped: release.skipped,
  problems: release.problems.length,
};
if (release.problems.length) {
  console.log(JSON.stringify(report, null, 2));
  for (const problem of release.problems.slice(0, 40)) console.error(`- ${problem}`);
  throw new Error("Release recusada: corrija os problemas acima (rode catalog:publish-media antes, se faltar mídia).");
}
if (manifest.publicBase !== mediaBase) {
  const message = `O manifesto foi gravado para ${manifest.publicBase}, não para ${mediaBase}: nada prova que os objetos estão nesse bucket.`;
  if (args.execute && !args["allow-media-base-mismatch"])
    throw new Error(`${message} Rode npm run catalog:publish-media -- --execute com as MEDIA_* de produção.`);
  console.error(`Aviso: ${message}`);
}

const client = new pg.Client({ connectionString, application_name: "cgdb-loader" });
await client.connect();
const table = (name) => `${client.escapeIdentifier(schema)}.${client.escapeIdentifier(name)}`;
const json = (value) => JSON.stringify(value);
try {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE catalog_publisher");
  } catch (error) {
    throw new Error(`O usuário da conexão precisa poder assumir catalog_publisher (a migração concede a postgres): ${error.message}`);
  }
  await client.query("SET LOCAL search_path = pg_catalog");
  await client.query("SET LOCAL statement_timeout = '120s'");
  await client.query("SET LOCAL lock_timeout = '5s'");
  const { rows: found } = await client.query(
    "SELECT count(*)::int AS n FROM pg_catalog.pg_tables WHERE schemaname = $1 AND tablename IN ('catalog_index','published_games','external_game_ids')",
    [schema],
  );
  if (found[0].n !== 3) throw new Error(`O schema ${schema} não tem as tabelas do CGDB; aplique a migração antes.`);

  const all = release.rows.map((row) => ({ id: row.id, revision: row.revision, listed: row.listed, payload: row.payload }));
  const { rows: [plan] } = await client.query(
    `WITH r AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, revision integer, listed boolean, payload jsonb))
     SELECT count(*) FILTER (WHERE p.id IS NULL)::int AS new,
            count(*) FILTER (WHERE p.revision < r.revision)::int AS newer,
            count(*) FILTER (WHERE p.revision = r.revision AND p.payload = r.payload AND p.listed = r.listed)::int AS unchanged,
            count(*) FILTER (WHERE p.revision = r.revision AND (p.payload <> r.payload OR p.listed <> r.listed))::int AS "sameRevisionChanged",
            count(*) FILTER (WHERE p.revision > r.revision)::int AS older,
            (SELECT count(*)::int FROM ${table("published_games")} q WHERE q.id <> ALL (SELECT id FROM r)) AS "notInRelease",
            (SELECT count(*)::int FROM ${table("published_games")}) AS "publishedBefore"
     FROM r LEFT JOIN ${table("published_games")} p ON p.id = r.id`,
    [json(all)],
  );
  report.plan = plan;

  const written = { index: 0, published: 0, externalIds: 0 };
  for (const batch of chunks(release.rows, 500)) {
    const index = await client.query(
      `INSERT INTO ${table("catalog_index")} AS c (id, title, aliases, priority, popularity)
       SELECT id, title, aliases, priority, popularity FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, title text, aliases text[], priority numeric, popularity numeric)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, aliases = EXCLUDED.aliases, priority = EXCLUDED.priority, popularity = EXCLUDED.popularity
       WHERE (c.title, c.aliases, c.priority, c.popularity) IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.aliases, EXCLUDED.priority, EXCLUDED.popularity)`,
      [json(batch.map(({ id, title, aliases, priority, popularity }) => ({ id, title, aliases, priority, popularity })))],
    );
    written.index += index.rowCount;
    const published = await client.query(
      `INSERT INTO ${table("published_games")} AS p (id, payload, revision, listed)
       SELECT id, payload, revision, listed FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, payload jsonb, revision integer, listed boolean)
       ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, revision = EXCLUDED.revision, listed = EXCLUDED.listed, published_at = now()
       WHERE EXCLUDED.revision > p.revision`,
      [json(batch.map(({ id, payload, revision, listed }) => ({ id, payload, revision, listed })))],
    );
    written.published += published.rowCount;
    const external = batch.flatMap((row) => row.externalIds.map((entry) => ({ game_id: row.id, ...entry })));
    if (external.length) {
      const ids = await client.query(
        `INSERT INTO ${table("external_game_ids")} AS e (game_id, provider, external_id, source_url)
         SELECT game_id, provider, external_id, source_url FROM jsonb_to_recordset($1::jsonb) AS x(game_id uuid, provider text, external_id text, source_url text)
         ON CONFLICT (provider, external_id) DO UPDATE SET game_id = EXCLUDED.game_id, source_url = EXCLUDED.source_url
         WHERE (e.game_id, e.source_url) IS DISTINCT FROM (EXCLUDED.game_id, EXCLUDED.source_url)`,
        [json(external)],
      );
      written.externalIds += ids.rowCount;
    }
  }
  report.written = written;

  const { rows: [after] } = await client.query(
    `SELECT (SELECT count(*)::int FROM ${table("published_games")}) AS published,
            (SELECT count(*)::int FROM ${table("published_games")} WHERE listed) AS listed,
            (SELECT count(*)::int FROM ${table("catalog_index")}) AS "catalogIndex",
            (SELECT count(*)::int FROM ${table("external_game_ids")}) AS "externalIds",
            (SELECT count(*)::int FROM jsonb_array_elements_text($1::jsonb) r(id)
              WHERE NOT EXISTS (SELECT 1 FROM ${table("published_games")} p WHERE p.id = r.id::uuid)) AS "missingAfter"`,
    [json(release.rows.map((row) => row.id))],
  );
  report.after = after;
  if (after.missingAfter) throw new Error(`${after.missingAfter} jogos da release não ficaram publicados.`);
  await client.query(args.execute ? "COMMIT" : "ROLLBACK");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}

console.log(JSON.stringify(report, null, 2));
console.log(
  args.execute
    ? `Gravado: ${report.written.published} fichas, ${report.written.index} linhas do índice, ${report.written.externalIds} ids externos.`
    : `Simulação (nada gravado): ${report.written.published} fichas seriam gravadas. Rode com --execute para gravar.`,
);

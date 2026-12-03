#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { CGDB_SCHEMA, assertCatalogSchema, planProductionLinks } from "./release.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    revert: { type: "boolean", default: false },
    mapping: { type: "string", default: resolve(root, ".local/catalog-mvp/legacy/mapping.json") },
    schema: { type: "string", default: CGDB_SCHEMA },
    "allow-unlinked": { type: "boolean", default: false },
  },
});

const schema = assertCatalogSchema(args.schema);
const connectionString = process.env.CGDB_DATABASE_URL;
if (!connectionString) throw new Error("Defina CGDB_DATABASE_URL (dono do banco: postgres).");

const client = new pg.Client({ connectionString, application_name: "cgdb-link-production" });
await client.connect();
const cgdb = (name) => `${client.escapeIdentifier(schema)}.${client.escapeIdentifier(name)}`;
const report = { mode: `${args.revert ? "revert" : "link"} ${args.execute ? "execute" : "dry-run"}`, schema };

async function referencedUnlinked(heldIds) {
  const { rows: fks } = await client.query(
    `SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
     FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass AND c.conrelid <> 'public.games'::regclass
     ORDER BY 1, 2`,
  );
  const sources = fks.map(({ tbl, col }) => `SELECT ${client.escapeIdentifier(col)} AS id FROM ${tbl}`);
  const { rows } = await client.query(
    `WITH referenced AS (${sources.join(" UNION ")} UNION SELECT unnest(backdrop_game_ids) FROM public.profiles)
     SELECT g.id, g.title FROM referenced r JOIN public.games g ON g.id = r.id
     WHERE g.custom_club_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.catalog_game_links l WHERE l.game_id = g.id)
       AND g.id <> ALL ($1::uuid[])
     ORDER BY g.title`,
    [heldIds],
  );
  return { tables: fks.length, rows };
}

try {
  await client.query("BEGIN");
  await client.query("SET LOCAL statement_timeout = '300s'");
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query("LOCK TABLE public.catalog_game_links IN SHARE ROW EXCLUSIVE MODE");

  if (args.revert) {
    const { rows } = await client.query(
      `WITH active AS (
         SELECT h.id, h.catalog_id, h.game_id, h.previous_game FROM ${cgdb("production_game_links")} h
         WHERE h.reverted_at IS NULL
           AND EXISTS (SELECT 1 FROM public.catalog_game_links l WHERE l.catalog_id = h.catalog_id AND l.game_id = h.game_id)
         FOR UPDATE
       ), restored AS (
         UPDATE public.games g SET
           (title, description, release_year, average_rating, genres, platforms, screenshot_urls, trailer_url, duration_hours, image_url) =
           (p.title, p.description, p.release_year, p.average_rating, p.genres, p.platforms, p.screenshot_urls, p.trailer_url, p.duration_hours, p.image_url)
         FROM active a CROSS JOIN LATERAL jsonb_populate_record(NULL::public.games, a.previous_game) p
         WHERE g.id = a.game_id
         RETURNING g.id
       ), unlinked AS (
         DELETE FROM public.catalog_game_links l USING active a
         WHERE l.catalog_id = a.catalog_id AND l.game_id = a.game_id
         RETURNING l.game_id
       ), marked AS (
         UPDATE ${cgdb("production_game_links")} h SET reverted_at = now() FROM active a WHERE h.id = a.id RETURNING h.id
       )
       SELECT (SELECT count(*) FROM active)::int AS active, (SELECT count(*) FROM restored)::int AS restored,
              (SELECT count(*) FROM unlinked)::int AS unlinked, (SELECT count(*) FROM marked)::int AS marked`,
    );
    report.revert = rows[0];
  } else {
    const mapping = JSON.parse(await readFile(args.mapping, "utf8"));
    const plan = planProductionLinks(mapping.entries);
    report.mapping = { links: plan.links.length, held: plan.held.length, problems: plan.problems.length };
    if (plan.problems.length) {
      for (const problem of plan.problems) console.error(`- ${problem}`);
      throw new Error("Mapeamento recusado: resolva as linhas acima (docs/catalog-enrichment.md, Reconciliação).");
    }
    const pairs = JSON.stringify(plan.links.map(({ gameId, catalogId }) => ({ game_id: gameId, catalog_id: catalogId })));
    const { rows: [conflicts] } = await client.query(
      `WITH plan AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(game_id uuid, catalog_id uuid))
       SELECT
         (SELECT coalesce(jsonb_agg(p.game_id), '[]') FROM plan p WHERE NOT EXISTS (SELECT 1 FROM public.games g WHERE g.id = p.game_id)) AS "missingGames",
         (SELECT coalesce(jsonb_agg(p.game_id), '[]') FROM plan p JOIN public.games g ON g.id = p.game_id WHERE g.custom_club_id IS NOT NULL) AS "customGames",
         (SELECT coalesce(jsonb_agg(p.catalog_id), '[]') FROM plan p WHERE NOT EXISTS (SELECT 1 FROM ${cgdb("published_games")} c WHERE c.id = p.catalog_id)) AS "missingCatalog",
         (SELECT coalesce(jsonb_agg(p.game_id), '[]') FROM plan p JOIN public.catalog_game_links l ON l.game_id = p.game_id WHERE l.catalog_id <> p.catalog_id) AS "gameLinkedElsewhere",
         (SELECT coalesce(jsonb_agg(p.catalog_id), '[]') FROM plan p JOIN public.catalog_game_links l ON l.catalog_id = p.catalog_id WHERE l.game_id <> p.game_id) AS "catalogLinkedElsewhere",
         (SELECT coalesce(jsonb_agg(p.catalog_id), '[]') FROM plan p JOIN public.games g ON g.id = p.catalog_id WHERE p.catalog_id <> p.game_id) AS "duplicateGameRow"`,
      [pairs],
    );
    const blocking = Object.entries(conflicts).filter(([, ids]) => ids.length);
    report.conflicts = Object.fromEntries(Object.entries(conflicts).map(([key, ids]) => [key, ids.length]));
    if (blocking.length) {
      for (const [key, ids] of blocking) console.error(`- ${key}: ${ids.slice(0, 20).join(", ")}`);
      throw new Error("Ligações recusadas: nada foi gravado.");
    }

    const { rows: [written] } = await client.query(
      `WITH plan AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(game_id uuid, catalog_id uuid)),
       fresh AS (
         SELECT p.* FROM plan p
         WHERE NOT EXISTS (SELECT 1 FROM public.catalog_game_links l WHERE l.game_id = p.game_id AND l.catalog_id = p.catalog_id)
       ), history AS (
         INSERT INTO ${cgdb("production_game_links")} (catalog_id, game_id, previous_game)
         SELECT f.catalog_id, f.game_id, to_jsonb(g) FROM fresh f JOIN public.games g ON g.id = f.game_id
         RETURNING 1
       ), linked AS (
         INSERT INTO public.catalog_game_links (catalog_id, game_id, revision)
         SELECT catalog_id, game_id, 0 FROM fresh
         RETURNING 1
       )
       SELECT (SELECT count(*) FROM plan)::int AS planned, (SELECT count(*) FROM history)::int AS history,
              (SELECT count(*) FROM linked)::int AS linked`,
      [pairs],
    );
    const { rows: [projected] } = await client.query(
      `WITH plan AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(game_id uuid, catalog_id uuid)),
       done AS (SELECT p.game_id, (public.project_catalog_game(c.payload)).id AS projected_id
                FROM plan p JOIN ${cgdb("published_games")} c ON c.id = p.catalog_id)
       SELECT count(*)::int AS calls,
              count(*) FILTER (WHERE projected_id <> game_id)::int AS "wrongRow"
       FROM done`,
      [pairs],
    );
    const { rows: [verified] } = await client.query(
      `WITH plan AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(game_id uuid, catalog_id uuid))
       SELECT count(*) FILTER (WHERE g.title = c.payload->>'title' AND l.revision = (c.payload->>'revision')::int)::int AS current,
              count(*)::int AS total
       FROM plan p JOIN public.games g ON g.id = p.game_id
       JOIN ${cgdb("published_games")} c ON c.id = p.catalog_id
       JOIN public.catalog_game_links l ON l.game_id = p.game_id AND l.catalog_id = p.catalog_id`,
      [pairs],
    );
    report.written = { ...written, projected: projected.calls };
    report.verified = verified;
    if (projected.wrongRow || verified.current !== plan.links.length)
      throw new Error(`Verificação falhou: ${projected.wrongRow} projeções em outra linha, ${verified.current}/${plan.links.length} jogos com os dados do CGDB.`);
    report.held = plan.held.map((entry) => `${entry.title} → mantido; referências seguem em ${entry.gameId} (principal ${entry.primaryGameId})`);
    const unlinked = await referencedUnlinked(plan.held.map((entry) => entry.gameId));
    report.referencedUnlinked = { fkTables: unlinked.tables, games: unlinked.rows.length, sample: unlinked.rows.slice(0, 20).map((row) => `${row.id} ${row.title}`) };
    if (unlinked.rows.length && !args["allow-unlinked"])
      throw new Error(`${unlinked.rows.length} jogos referenciados em produção ficaram sem ficha do CGDB: refaça a exportação e a reconciliação, ou use --allow-unlinked conscientemente.`);
  }
  await client.query(args.execute ? "COMMIT" : "ROLLBACK");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.log(JSON.stringify(report, null, 2));
  throw error;
} finally {
  await client.end();
}

console.log(JSON.stringify(report, null, 2));
console.log(args.execute ? "Gravado." : "Simulação: tudo foi desfeito (ROLLBACK). Rode com --execute para gravar.");

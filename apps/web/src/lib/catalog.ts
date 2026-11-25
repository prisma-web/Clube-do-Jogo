import "server-only";
import { localDevelopment } from "./local-preview";
import pg from "pg";
import type { CatalogClient, CatalogGame } from "@clube/catalog-contracts";
import { catalogRankSql, normalizeSearch } from "@clube-do-jogo/domain/search";
import { genrePatterns, platformCatalog } from "./catalog-taxonomy";
import { createFileCatalog } from "./file-catalog";
import { localCatalogDirectory } from "./local-catalog";
let pool: pg.Pool | undefined;
export function catalogDatabase() {
  if (!process.env.CATALOG_DATABASE_URL) throw new Error("Catalog unavailable");
  return (pool ||= new pg.Pool({
    connectionString: process.env.CATALOG_DATABASE_URL,
    options: "-c role=catalog_app",
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  }));
}
/** Relevance of a catalog row to the query ($9 normalized query, $10 its words): docs in domain/search.ts. */
const RANK_SQL = catalogRankSql("i.title", "i.aliases", "$9::text", "$10");

const postgresCatalog: CatalogClient = {
  async search(query, options = {}) {
    const normalized = normalizeSearch(query);
    const sort =
      options.sort === "rated"
        ? "(p.payload->>'average_rating')::numeric DESC NULLS LAST"
        : options.sort === "recent"
          ? "(p.payload->>'release_year')::int DESC NULLS LAST"
          : "i.priority DESC";
    const { rows } = await catalogDatabase().query(
      `SELECT p.payload FROM published_games p JOIN catalog_index i ON i.id=p.id
   CROSS JOIN LATERAL (SELECT CASE WHEN $9::text='' THEN 0 ELSE ${RANK_SQL} END AS rank,
     EXISTS(SELECT 1 FROM external_game_ids e WHERE e.game_id=i.id
       AND (e.external_id=$8 OR e.provider||':'||e.external_id=$8)) AS external) r
   WHERE (r.rank IS NOT NULL OR r.external OR i.title ILIKE $1 OR EXISTS(SELECT 1 FROM unnest(i.aliases) a WHERE a ILIKE $1))
   AND ($4::text[] IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.payload->'genres') g WHERE g ILIKE ANY($4)))
   AND ($5::text[] IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.payload->'platforms') g WHERE g ILIKE ANY($5)))
   AND ($6::int IS NULL OR (p.payload->>'release_year')::int=$6)
   AND ($7::boolean=false OR (p.payload->>'release_year')::int>extract(year FROM now()))
   ORDER BY CASE WHEN r.external THEN 0 ELSE COALESCE(r.rank,3) END,${sort},p.id LIMIT $2 OFFSET $3`,
      [
        `%${query.replace(/[\\%_]/g, "\\$&")}%`,
        Math.floor(Math.min(40, Math.max(1, options.limit || 24))),
        Math.floor(Math.max(0, options.offset || 0)),
        options.genre
          ? genrePatterns(options.genre).map((g) => `%${g}%`)
          : null,
        options.platform
          ? platformCatalog.find((p) => p.name === options.platform)
              ?.aliases || [options.platform]
          : null,
        options.year || null,
        options.sort === "anticipated",
        query.trim(),
        normalized,
        normalized ? normalized.split(" ") : [],
      ],
    );
    return rows.map((row) => row.payload as CatalogGame);
  },
  async get(id) {
    const { rows } = await catalogDatabase().query(
      "SELECT payload FROM published_games WHERE id=$1",
      [id],
    );
    return rows[0]?.payload || null;
  },
  request: (id) => requestPostgresCatalogGame(id),
};

/**
 * Queues a pending game and raises its demand once per member: repeated requests by the same
 * person (or a script at the rate limit) no longer push a game ahead of others. Uses
 * `catalog_demand` (infra/catalog-db/011_catalog_demand.sql); until that table exists the
 * previous behaviour (one demand point per request) is kept.
 */
async function requestPostgresCatalogGame(id: string, requester?: string) {
  const db = catalogDatabase();
  const { rows } = await db.query(
    "SELECT id,EXISTS(SELECT 1 FROM published_games p WHERE p.id=i.id) AS published FROM catalog_index i WHERE id=$1",
    [id],
  );
  if (!rows.length) return "not_allowed" as const;
  if (rows[0].published) return "published" as const;
  await db.query(
    `INSERT INTO catalog_jobs(game_id) VALUES($1) ON CONFLICT(game_id) DO NOTHING`,
    [id],
  );
  let firstRequest = true;
  if (requester) {
    try {
      const inserted = await db.query(
        "INSERT INTO catalog_demand(game_id,requester) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING 1",
        [id, requester],
      );
      firstRequest = Boolean(inserted.rowCount);
    } catch (error) {
      if ((error as { code?: string }).code !== "42P01") throw error;
    }
  }
  if (firstRequest)
    await db.query(
      "UPDATE catalog_index SET demand=LEAST(demand+1,1000000) WHERE id=$1",
      [id],
    );
  return "queued" as const;
}

// Source selection does not enable the simplified MVP UI or bypass product authentication.
export const catalog: CatalogClient =
  localDevelopment() && process.env.CATALOG_SOURCE === "local-file"
    ? createFileCatalog(localCatalogDirectory(), {
        genreAliases: genrePatterns,
        platformAliases: (name) =>
          platformCatalog.find((p) => p.name === name)?.aliases || [name],
      })
    : postgresCatalog;

/** Request route entry point: per-member demand in the shared catalog, idempotent file outbox locally. */
export function requestCatalogGame(id: string, requester: string) {
  return catalog === postgresCatalog
    ? requestPostgresCatalogGame(id, requester)
    : catalog.request(id);
}

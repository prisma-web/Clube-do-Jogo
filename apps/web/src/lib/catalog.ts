import "server-only";
import pg from "pg";
import type { CatalogClient, CatalogGame } from "@clube/catalog-contracts";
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
const postgresCatalog: CatalogClient = {
  async search(query, options = {}) {
    const sort =
      options.sort === "rated"
        ? "(p.payload->>'average_rating')::numeric DESC NULLS LAST"
        : options.sort === "recent"
          ? "(p.payload->>'release_year')::int DESC NULLS LAST"
          : "i.priority DESC";
    const { rows } = await catalogDatabase().query(
      `SELECT p.payload FROM published_games p JOIN catalog_index i ON i.id=p.id
   WHERE (i.title ILIKE $1 OR EXISTS(SELECT 1 FROM unnest(i.aliases) a WHERE a ILIKE $1)
     OR EXISTS(SELECT 1 FROM external_game_ids e WHERE e.game_id=i.id
       AND (e.external_id=$8 OR e.provider||':'||e.external_id=$8)))
   AND ($4::text[] IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.payload->'genres') g WHERE g ILIKE ANY($4)))
   AND ($5::text[] IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.payload->'platforms') g WHERE g ILIKE ANY($5)))
   AND ($6::int IS NULL OR (p.payload->>'release_year')::int=$6)
   AND ($7::boolean=false OR (p.payload->>'release_year')::int>extract(year FROM now()))
   ORDER BY ${sort},p.id LIMIT $2 OFFSET $3`,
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
  async request(id) {
    const db = catalogDatabase();
    const { rows } = await db.query(
      "SELECT id,EXISTS(SELECT 1 FROM published_games p WHERE p.id=i.id) AS published FROM catalog_index i WHERE id=$1",
      [id],
    );
    if (!rows.length) return "not_allowed";
    if (rows[0].published) return "published";
    await db.query(
      `INSERT INTO catalog_jobs(game_id) VALUES($1) ON CONFLICT(game_id) DO NOTHING`,
      [id],
    );
    await db.query(
      "UPDATE catalog_index SET demand=LEAST(demand+1,1000000) WHERE id=$1",
      [id],
    );
    return "queued";
  },
};
// Source selection does not enable the simplified MVP UI or bypass product authentication.
export const catalog: CatalogClient =
  process.env.NODE_ENV === "development" &&
  process.env.CATALOG_SOURCE === "local-file"
    ? createFileCatalog(localCatalogDirectory(), {
        genreAliases: genrePatterns,
        platformAliases: (name) =>
          platformCatalog.find((p) => p.name === name)?.aliases || [name],
      })
    : postgresCatalog;

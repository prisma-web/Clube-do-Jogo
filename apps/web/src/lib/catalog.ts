import "server-only";
import { hostedSupabase, localDevelopment } from "./local-preview";
import pg from "pg";
import type { CatalogClient, CatalogGame } from "@clube/catalog-contracts";
import { genrePatterns, platformCatalog } from "@clube-do-jogo/domain/catalog-taxonomy";
import { assignLinkSlugs, isLinkSlug, type LinkSegment } from "@clube-do-jogo/domain";
import type { LinkResolution } from "@clube-do-jogo/data";
import { cfBackend } from "./cf-backend";
import { createFileCatalog } from "./file-catalog";
import { localCatalogDirectory, readLocalCatalog } from "./local-catalog";
import { catalogPoolConfig } from "./catalog-pool";
import { catalogSearchSql } from "./catalog-search-sql";
import { serverSecret } from "./server-secret";
import { productionLinksSql, type ProductionLink } from "./visitor-catalog";
let pool: pg.Pool | undefined;
let supabaseCatalogLogged = false;

function leftOnSupabase(url: string) {
  return URL.canParse(url) && hostedSupabase.test(new URL(url).hostname);
}

export async function catalogDatabaseUrl() {
  const url = process.env.CATALOG_DATABASE_URL || (await serverSecret("catalog_database_url"));
  if (!cfBackend || !url || !leftOnSupabase(url)) return url;
  if (!supabaseCatalogLogged)
    console.error("CATALOG_DATABASE_URL still points at Supabase, which Cloudflare mode does not use: set it to the Neon catalog.");
  supabaseCatalogLogged = true;
  return null;
}
function openPool(url: string) {
  const opened = new pg.Pool(catalogPoolConfig(url));
  opened.on("error", ({ code, message }: Error & { code?: string }) =>
    console.error("Idle catalog connection lost:", code ?? "no code", message),
  );
  return opened;
}

export async function catalogDatabase() {
  if (pool) return pool;
  const url = await catalogDatabaseUrl();
  if (!url) throw new Error("Catalog unavailable");
  return (pool ||= openPool(url));
}
const postgresCatalog: CatalogClient = {
  async search(query, options = {}) {
    const { text, values } = catalogSearchSql(query, options);
    const { rows } = await (await catalogDatabase()).query(text, values);
    return rows.map((row) => row.payload as CatalogGame);
  },
  async get(id) {
    const { rows } = await (await catalogDatabase()).query(
      "SELECT payload FROM published_games WHERE id=$1",
      [id],
    );
    return rows[0]?.payload || null;
  },
  request: (id) => requestPostgresCatalogGame(id),
};

async function requestPostgresCatalogGame(id: string, requester?: string) {
  const db = await catalogDatabase();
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

export const catalog: CatalogClient =
  localDevelopment() && process.env.CATALOG_SOURCE === "local-file"
    ? createFileCatalog(localCatalogDirectory(), {
        genreAliases: genrePatterns,
        platformAliases: (name) =>
          platformCatalog.find((p) => p.name === name)?.aliases || [name],
      })
    : postgresCatalog;

export async function productionLinks(ids: string[]): Promise<ProductionLink[]> {
  if (catalog !== postgresCatalog || !ids.length) return [];
  return (await (await catalogDatabase()).query(productionLinksSql, [ids])).rows;
}

export function requestCatalogGame(id: string, requester: string) {
  return catalog === postgresCatalog
    ? requestPostgresCatalogGame(id, requester)
    : catalog.request(id);
}

const SLUG_SCHEMA_MISSING = new Set(["42703", "42P01"]);
const SLUG_BY_NAME = `SELECT p.id, p.slug FROM published_games p WHERE p.slug = $1
  UNION ALL SELECT p.id, p.slug FROM game_slug_history h JOIN published_games p ON p.id = h.game_id WHERE h.slug = $1 LIMIT 1`;
const SLUG_BY_ID = "SELECT p.id, to_jsonb(p)->>'slug' AS slug FROM published_games p WHERE p.id = $1";
let fileSlugs: Promise<Map<string, string>> | undefined;

async function catalogSlugRow(segment: LinkSegment): Promise<{ id: string; slug: string | null } | null> {
  if (catalog !== postgresCatalog) {
    fileSlugs ||= readLocalCatalog().then(({ games }) => assignLinkSlugs("jogo", games));
    const slugs = await fileSlugs;
    if ("id" in segment) return slugs.has(segment.id) ? { id: segment.id, slug: slugs.get(segment.id) ?? null } : null;
    const id = [...slugs].find(([, slug]) => slug === segment.slug)?.[0];
    return id ? { id, slug: segment.slug } : null;
  }
  const db = await catalogDatabase();
  try {
    if ("slug" in segment) return (await db.query(SLUG_BY_NAME, [segment.slug])).rows[0] ?? null;
    const linked = (await productionLinks([segment.id])).find(({ game_id }) => game_id === segment.id);
    return (await db.query(SLUG_BY_ID, [linked?.catalog_id ?? segment.id])).rows[0] ?? null;
  } catch (error) {
    if (SLUG_SCHEMA_MISSING.has((error as { code?: string }).code ?? "")) return null;
    throw error;
  }
}

export async function catalogGameLink(segment: LinkSegment): Promise<LinkResolution | null> {
  const row = await catalogSlugRow(segment);
  if (!row) return null;
  const link = (await productionLinks([row.id])).find(({ catalog_id }) => catalog_id === row.id);
  return { id: link?.game_id ?? row.id, slug: row.slug && isLinkSlug(row.slug) ? row.slug : null };
}

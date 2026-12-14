import { CATALOG_EDGE_MAX_QUERY_LENGTH } from "@clube-do-jogo/domain/search";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../env";
import { clientIp, edgeLimit } from "../middleware/rate-limit";
import type { Fetcher } from "../push/message";
import { isPublicHttpsUrl } from "../public-url";

export type CatalogCacheDeps = { fetch: Fetcher };

type Verdict = "HIT" | "MISS" | "BYPASS";
type Target = { key: string; upstream: string; ttl: number };

const LIST_TTL_SECONDS = 300;
const GAME_TTL_SECONDS = 900;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 10_000;
const CATALOG_SOURCES = new Set(["popular", "rated", "recent", "anticipated"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFUSED_CACHE_CONTROL = /(?:^|,)\s*(?:private|no-store|no-cache)\s*(?:[=,]|$)/i;
const SHARED_CACHE_CONTROL = /(?:^|,)\s*(?:public\s*(?:,|$)|s-maxage\s*=)/i;
const REFUSED_VARY = /(?:^|,)\s*(?:\*|cookie|authorization)\s*(?:,|$)/i;

class BadRequest extends Error {}

function sorted(entries: Array<[string, string | undefined]>): URLSearchParams {
  const kept = entries.filter((entry): entry is [string, string] => entry[1] !== undefined);
  return new URLSearchParams(kept.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function positiveInteger(value: string | null): string | undefined {
  if (value === null) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? String(parsed) : undefined;
}

function withQuery(base: string, query: URLSearchParams): string {
  const search = query.toString();
  return search ? `${base}?${search}` : base;
}

function listTarget(path: string, upstream: string, query: URLSearchParams): Target {
  return {
    key: withQuery(path, query),
    upstream: withQuery(upstream, sorted([...query, ["anonymous", "1"]])),
    ttl: LIST_TTL_SECONDS,
  };
}

function discoverTarget(params: URLSearchParams): Target {
  const source = params.get("source") ?? "popular";
  if (!CATALOG_SOURCES.has(source)) throw new BadRequest("unsupported_source");
  const q = params.get("q")?.trim() ?? "";
  if (q.length > CATALOG_EDGE_MAX_QUERY_LENGTH) throw new BadRequest("invalid_query");
  const offset = Math.max(0, Number(params.get("offset")) || 0);
  const limit = Math.max(1, Math.min(40, Number(params.get("limit")) || 24));
  if (!Number.isInteger(offset) || !Number.isInteger(limit)) throw new BadRequest("invalid_page");
  return listTarget(
    "/v1/catalog/discover",
    "/api/discover",
    sorted([
      ["source", source],
      ["q", q || undefined],
      ["genre", positiveInteger(params.get("genre"))],
      ["platform", positiveInteger(params.get("platform"))],
      ["year", positiveInteger(params.get("year"))],
      ["offset", offset ? String(offset) : undefined],
      ["limit", limit === 24 ? undefined : String(limit)],
    ]),
  );
}

function searchTarget(params: URLSearchParams): Target {
  const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (q.length < 2 || q.length > CATALOG_EDGE_MAX_QUERY_LENGTH) throw new BadRequest("invalid_query");
  return listTarget("/v1/catalog/search", "/api/search", sorted([["q", q]]));
}

function gameTarget(id: string): Target {
  if (!UUID.test(id)) throw new BadRequest("invalid_game");
  const canonical = id.toLowerCase();
  return { key: `/v1/catalog/games/${canonical}`, upstream: `/api/catalog/games/${canonical}?anonymous=1`, ttl: GAME_TTL_SECONDS };
}

function catalogOrigin(value: string | undefined): string | null {
  if (!value || !isPublicHttpsUrl(value)) return null;
  const url = new URL(value);
  if (url.pathname !== "/" || url.search || url.hash) return null;
  return url.origin;
}

function labelled(response: Response, verdict: Verdict): Response {
  const out = new Response(response.body, response);
  out.headers.set("x-catalog-cache", verdict);
  return out;
}

function bypass(status: number, body: BodyInit, retryAfter?: string | null): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "cache-control": "private, no-store",
    "x-catalog-cache": "BYPASS",
  };
  if (status === 429) {
    headers["access-control-expose-headers"] = "x-catalog-cache";
    if (retryAfter) headers["retry-after"] = retryAfter;
  }
  return new Response(body, { status, headers });
}

const failure = (status: number, error: string) => bypass(status, JSON.stringify({ error }));

const json = (response: Response) => /^application\/json\b/i.test(response.headers.get("content-type") ?? "");

function shareable(upstream: Response): boolean {
  const cacheControl = upstream.headers.get("cache-control") ?? "";
  return (
    upstream.status === 200 &&
    !upstream.headers.has("set-cookie") &&
    SHARED_CACHE_CONTROL.test(cacheControl) &&
    !REFUSED_CACHE_CONTROL.test(cacheControl) &&
    !REFUSED_VARY.test(upstream.headers.get("vary") ?? "")
  );
}

async function boundedBody(response: Response): Promise<ArrayBuffer | null> {
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const body = await response.arrayBuffer();
  return body.byteLength > MAX_BODY_BYTES ? null : body;
}

async function serve(c: Context<AppEnv>, deps: CatalogCacheDeps, target: () => Target): Promise<Response> {
  const origin = catalogOrigin(c.env.CATALOG_ORIGIN);
  if (!origin) return failure(503, "catalog_unavailable");
  let resolved: Target;
  try {
    resolved = target();
  } catch (error) {
    if (error instanceof BadRequest) return failure(400, error.message);
    throw error;
  }
  const cache = caches.default;
  const key = new Request(new URL(resolved.key, c.req.url).toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return labelled(hit, "HIT");

  let upstream: Response;
  try {
    upstream = await deps.fetch(`${origin}${resolved.upstream}`, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return failure(502, "catalog_unavailable");
  }
  if (!json(upstream) || (upstream.status !== 200 && upstream.status < 400)) {
    await upstream.body?.cancel();
    return failure(502, "catalog_unavailable");
  }
  let body: ArrayBuffer | null;
  try {
    body = await boundedBody(upstream);
  } catch {
    return failure(502, "catalog_unavailable");
  }
  if (!body) return failure(502, "catalog_too_large");
  if (!shareable(upstream)) return bypass(upstream.status, body, upstream.headers.get("retry-after"));

  const stored = new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, s-maxage=${resolved.ttl}, stale-while-revalidate=${resolved.ttl * 2}`,
    },
  });
  await cache.put(key, stored.clone());
  return labelled(stored, "MISS");
}

export function catalogCacheRoutes(deps: CatalogCacheDeps) {
  const app = new Hono<AppEnv>();
  app.use("*", edgeLimit("ANON_LIMITER", clientIp));
  app.get("/discover", (c) => serve(c, deps, () => discoverTarget(new URL(c.req.url).searchParams)));
  app.get("/search", (c) => serve(c, deps, () => searchTarget(new URL(c.req.url).searchParams)));
  app.get("/games/:id", (c) => serve(c, deps, () => gameTarget(c.req.param("id"))));
  return app;
}

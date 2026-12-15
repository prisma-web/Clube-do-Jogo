import type { ApiTransport } from "@clube-do-jogo/data";
import { CATALOG_EDGE_MAX_QUERY_LENGTH } from "@clube-do-jogo/domain/search";
import { apiFetch } from "./api-client";
import { clientLocalDevelopment } from "./local-preview";

const DISCOVER_ROUTE = "/api/discover";
const EDGE_DISCOVER_ROUTE = "/v1/catalog/discover";
const PUBLIC_SOURCES = new Set(["popular", "recent", "anticipated", "rated", "announced"]);
const PUBLIC_PARAMETERS = new Set(["q", "limit", "offset", "year", "platform", "genre", "source"]);
const FORWARDED_INIT = new Set(["method", "signal"]);

export function catalogEdgeOrigin(value: string | undefined): string | null {
  if (!value || !/^https:\/\/[^\s/\\@?#]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname.startsWith("[") ? null : url.origin;
  } catch {
    return null;
  }
}

export const catalogEdge = catalogEdgeOrigin(process.env.NEXT_PUBLIC_CATALOG_EDGE_URL);

export interface CatalogSession {
  sessionKnown: boolean;
  userId: string | null;
  clubId: string | null;
  isDemo: boolean;
}

export function catalogVisitorEdge(session: CatalogSession, origin: string | null = catalogEdge): string | null {
  const visitor = session.sessionKnown && !session.userId && !session.clubId && !session.isDemo;
  return visitor && !clientLocalDevelopment() ? origin : null;
}

function edgeDiscoverUrl(origin: string, path: string, init: RequestInit | undefined): string | null {
  if (init && Object.entries(init).some(([key, value]) => value !== undefined && !FORWARDED_INIT.has(key))) return null;
  if ((init?.method ?? "GET").toUpperCase() !== "GET") return null;
  const query = path.indexOf("?");
  if ((query < 0 ? path : path.slice(0, query)) !== DISCOVER_ROUTE || path.includes("#")) return null;
  const params = new URLSearchParams(query < 0 ? "" : path.slice(query + 1));
  const names = [...params.keys()];
  if (names.some((name) => !PUBLIC_PARAMETERS.has(name)) || new Set(names).size !== names.length) return null;
  if (!PUBLIC_SOURCES.has(params.get("source") ?? "")) return null;
  if ((params.get("q") ?? "").trim().length > CATALOG_EDGE_MAX_QUERY_LENGTH) return null;
  return `${origin}${EDGE_DISCOVER_ROUTE}?${params}`;
}

function edgeFetch(origin: string): ApiTransport["request"] {
  return async (path, init) => {
    const url = edgeDiscoverUrl(origin, path, init);
    if (!url) return apiFetch(path, init);
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: init?.signal,
      });
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      return apiFetch(path, init);
    }
    const originLimited = response.status === 429 && response.headers.get("x-catalog-cache") === "BYPASS";
    if (response.status < 500 && !originLimited) return response;
    await response.body?.cancel().catch(() => undefined);
    init?.signal?.throwIfAborted();
    return apiFetch(path, init);
  };
}

export function webApiTransport(edge: string | null): ApiTransport {
  return { request: edge ? edgeFetch(edge) : apiFetch };
}

import { CATALOG_GAME_COLUMNS } from "@clube-do-jogo/data";
import type { Game } from "./types";

const catalogKeys = CATALOG_GAME_COLUMNS.split(",");

export function publicCatalogGame<T extends Game>(game: T): Game {
  const out: Record<string, unknown> = {};
  for (const key of catalogKeys) if (key in game) out[key] = (game as unknown as Record<string, unknown>)[key];
  return out as unknown as Game;
}

const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const publicCatalogApi = new RegExp(
  `^/api/(?:discover|explore|search(?:/all)?|platforms/search|games/${UUID}(?:/mugshots)?)$`,
  "i",
);

export function isPublicCatalogApi(method: string, pathname: string) {
  return (method === "GET" || method === "HEAD") && publicCatalogApi.test(pathname);
}

const SHARED_CATALOG_API = new Set(["/api/discover", "/api/explore", "/api/search"]);
const ANONYMOUS = "anonymous";
const SHARED = "public, s-maxage=120, stale-while-revalidate=600";
const PRIVATE = "private, no-store";

export function sharedCatalogUrl(method: string, url: URL) {
  if (!isPublicCatalogApi(method, url.pathname) || !SHARED_CATALOG_API.has(url.pathname)) return null;
  const shared = new URL(url);
  shared.searchParams.set(ANONYMOUS, "1");
  return shared;
}

export function catalogCacheControl(request: Request, shareable: boolean) {
  return shareable && new URL(request.url).searchParams.has(ANONYMOUS) ? SHARED : PRIVATE;
}

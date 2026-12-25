import { CATALOG_GAME_COLUMNS } from "@clube-do-jogo/data";
import type { Game } from "./types";

const catalogKeys = CATALOG_GAME_COLUMNS.split(",");

export function publicCatalogGame<T extends Game>(game: T): Game {
  const out: Record<string, unknown> = {};
  for (const key of catalogKeys) if (key in game) out[key] = (game as unknown as Record<string, unknown>)[key];
  return out as unknown as Game;
}

export function sharedCatalogGame(game: Game): Game {
  return { ...publicCatalogGame(game), release_date: game.release_date ?? null };
}

const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const publicCatalogApi = new RegExp(
  `^/api/(?:discover|explore(?:/(?:lists|people))?|search(?:/all)?|lists/[^/]+|profiles/[^/]+(?:/(?:diary|people))?|platforms/search|games/${UUID}(?:/(?:mugshots|reviews|lists))?|catalog/games/${UUID}|links/(?:jogo|perfil|lista)/[^/]+)$`,
  "i",
);

export function isPublicCatalogApi(method: string, pathname: string) {
  return (method === "GET" || method === "HEAD") && publicCatalogApi.test(pathname);
}

const SHARED_CATALOG_API = new Set(["/api/discover", "/api/explore", "/api/search"]);
const sharedCatalogGameApi = new RegExp(`^/api/(?:catalog/games/${UUID}|games/${UUID}/(?:reviews|lists))$`, "i");
const VISITOR_COPY = "anonymous";
const SHARED_FRESH_SECONDS = 120;
const SHARED_STALE_SECONDS = 600;
export const SHARED_CATALOG = { freshSeconds: SHARED_FRESH_SECONDS, oldestSeconds: SHARED_FRESH_SECONDS + SHARED_STALE_SECONDS };
export const SHARED_CATALOG_GAMES = { freshSeconds: 60 * 60, oldestSeconds: 7 * 24 * 60 * 60 };
const SHARED = `public, s-maxage=${SHARED_FRESH_SECONDS}, stale-while-revalidate=${SHARED_STALE_SECONDS}`;
const PRIVATE = "private, no-store";
export const SHARED_GAME_CACHE_CONTROL = "public, s-maxage=900, stale-while-revalidate=1800";

export function carriesCredentials(headers: Headers) {
  return headers.has("authorization") || (headers.get("cookie") ?? "").split(";").some((pair) => pair.trimStart().startsWith("sb-"));
}

export function catalogRewrite(method: string, url: URL, visitor: boolean) {
  const shared =
    visitor &&
    isPublicCatalogApi(method, url.pathname) &&
    (SHARED_CATALOG_API.has(url.pathname) || sharedCatalogGameApi.test(url.pathname));
  if (!shared && !url.searchParams.has(VISITOR_COPY)) return null;
  const target = new URL(url);
  target.searchParams.delete(VISITOR_COPY);
  if (shared) target.searchParams.set(VISITOR_COPY, "1");
  return target.href === url.href ? null : target;
}

export function sharedCatalogVisitor(request: Request) {
  return new URL(request.url).searchParams.has(VISITOR_COPY) && !carriesCredentials(request.headers);
}

export function catalogCacheControl(shareable: boolean) {
  return shareable ? SHARED : PRIVATE;
}

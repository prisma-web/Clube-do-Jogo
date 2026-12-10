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

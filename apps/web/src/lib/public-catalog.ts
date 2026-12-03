import type { Game } from "./types";

export const CATALOG_GAME_COLUMNS =
  "id,igdb_id,title,duration_hours,average_rating,release_year,image_url,description,created_at,screenshot_urls,trailer_url,genres,platforms,platform_ids,custom_club_id";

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

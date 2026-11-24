import type { Game } from "./types";

/**
 * The catalog read without an account (product decision of 24 Nov 2026: viewing needs no account,
 * doing does). Shared by the proxy (which API requests a signed-out caller may make), the routes
 * (what they may answer) and the game page (what it may select).
 */

/**
 * The `games` columns the `anon` role may read (migration 20261130060000_public_profiles.sql grants
 * exactly these): no `winner_month` (legacy club data) and none of the custom game's
 * `created_by` / `merged_*`. A signed-out `select("*")` on `games` fails, so readers use this list.
 */
export const CATALOG_GAME_COLUMNS =
  "id,igdb_id,title,duration_hours,average_rating,release_year,image_url,description,created_at,screenshot_urls,trailer_url,genres,platforms,platform_ids,custom_club_id";

const catalogKeys = CATALOG_GAME_COLUMNS.split(",");

/** A game as a signed-out reader may see it: the catalog columns only (rows projected by the service role carry more). */
export function publicCatalogGame<T extends Game>(game: T): Game {
  const out: Record<string, unknown> = {};
  for (const key of catalogKeys) if (key in game) out[key] = (game as unknown as Record<string, unknown>)[key];
  return out as unknown as Game;
}

const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const publicCatalogApi = new RegExp(
  `^/api/(?:discover|search|platforms/search|games/${UUID}(?:/mugshots)?)$`,
  "i",
);

/**
 * API requests a caller without a session may make: reads of the catalog (Explorar, the catalog
 * search, a game page and its characters). Every write, `/api/games/<id>/media` (it queues catalog
 * work), clubs and personal data still need a session. `/api/discover` answers its club and friends
 * sources only with a session (the route checks).
 */
export function isPublicCatalogApi(method: string, pathname: string) {
  return (method === "GET" || method === "HEAD") && publicCatalogApi.test(pathname);
}

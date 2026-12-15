import type { CatalogGame } from "@clube/catalog-contracts";
import { publicCatalogGame } from "./public-catalog";
import type { Game } from "./types";

export interface ProductionLink {
  catalog_id: string;
  game_id: string;
  igdb_id: number | null;
  platform_ids: number[] | null;
}

export const productionLinksSql = `SELECT catalog_id, game_id, previous_game->'igdb_id' AS igdb_id, previous_game->'platform_ids' AS platform_ids
  FROM production_game_links WHERE reverted_at IS NULL AND (catalog_id = ANY($1::uuid[]) OR game_id = ANY($1::uuid[]))`;

const PLACEHOLDER = "/game-placeholder.svg";

export function visitorGames(found: CatalogGame[], links: ProductionLink[]): Game[] {
  const linkOf = new Map(links.map((link) => [link.catalog_id, link]));
  const catalogIdOf = new Map(links.map((link) => [link.game_id, link.catalog_id]));
  return found.flatMap((entry) => {
    const link = linkOf.get(entry.id);
    const id = link?.game_id ?? entry.id;
    if ((catalogIdOf.get(id) ?? entry.id) !== entry.id) return [];
    return [
      publicCatalogGame({
        id,
        igdb_id: link?.igdb_id ?? null,
        title: entry.title,
        duration_hours: entry.duration_hours,
        average_rating: entry.average_rating,
        release_year: entry.release_year,
        release_date: entry.release_date ?? null,
        image_url: entry.image_url ?? PLACEHOLDER,
        description: entry.description,
        screenshot_urls: entry.screenshot_urls,
        trailer_url: entry.trailer_url,
        genres: entry.genres,
        platforms: entry.platforms,
        platform_ids: link?.platform_ids ?? [],
        custom_club_id: null,
      }),
    ];
  });
}

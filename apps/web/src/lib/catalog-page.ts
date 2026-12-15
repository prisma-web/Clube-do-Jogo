import type { CatalogClient } from "@clube/catalog-contracts";
import { gameAnnouncement, type AnnouncedGame, type ExplorePage } from "@clube-do-jogo/domain";
import { catalog } from "./catalog";
import { projectCatalogEntries, projectCatalogGames } from "./catalog-projection";
import { publicCatalogGame } from "./public-catalog";
import type { Game } from "./types";

export async function readCatalogPage(
  query: string,
  options: NonNullable<Parameters<CatalogClient["search"]>[1]>,
  signedIn: boolean | Promise<boolean>,
): Promise<ExplorePage<Game>> {
  const [{ found, games }, member] = await Promise.all([
    catalog.search(query, options).then(async (found) => ({ found, games: await projectCatalogGames(found) })),
    signedIn,
  ]);
  return {
    items: member ? games : games.map(publicCatalogGame),
    hasMore: options.limit !== undefined && found.length === options.limit,
  };
}

export async function readAnnouncedPage(
  options: { offset?: number; limit: number; announcedWithinDays?: number },
  signedIn: boolean | Promise<boolean>,
): Promise<ExplorePage<AnnouncedGame>> {
  const [found, member] = await Promise.all([catalog.search("", { ...options, sort: "announced" }), signedIn]);
  const entries = await projectCatalogEntries(found);
  return {
    items: entries.flatMap(({ source, game }) => {
      const announcement = gameAnnouncement(source);
      return announcement ? [{ game: member ? game : publicCatalogGame(game), announcement }] : [];
    }),
    hasMore: found.length === options.limit,
  };
}

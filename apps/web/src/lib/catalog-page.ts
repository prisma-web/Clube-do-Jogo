import type { CatalogClient } from "@clube/catalog-contracts";
import type { ExplorePage } from "@clube-do-jogo/domain";
import { catalog } from "./catalog";
import { projectCatalogGames } from "./catalog-projection";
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

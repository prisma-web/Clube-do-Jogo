import type { CatalogClient, CatalogGame } from "@clube/catalog-contracts";
import { gameAnnouncement, type AnnouncedGame, type ExplorePage } from "@clube-do-jogo/domain";
import { catalog } from "./catalog";
import { sharedCatalogRead } from "./catalog-cache";
import { visitorCatalogEntries } from "./catalog-game";
import { projectCatalogEntries } from "./catalog-projection";
import { cfBackend } from "./cf-backend";
import { publicCatalogGame, SHARED_CATALOG, SHARED_CATALOG_GAMES, sharedCatalogGame } from "./public-catalog";
import type { Game } from "./types";

type SearchOptions = NonNullable<Parameters<CatalogClient["search"]>[1]>;

function searchCatalog(query: string, options: SearchOptions, member: boolean): Promise<CatalogGame[]> {
  if (!member || query) return catalog.search(query, options);
  const { sort, offset, limit, genre, platform, year, announcedWithinDays } = options;
  return sharedCatalogRead("catalog-search", [sort, offset, limit, genre, platform, year, announcedWithinDays], SHARED_CATALOG, async () =>
    (await catalog.search("", options)).map((game) => ({ ...game, details: undefined })),
  );
}

async function gamesForMembers(found: CatalogGame[]): Promise<[string, Game][]> {
  return (await projectCatalogEntries(found)).map(({ source, game }) => [source.id, sharedCatalogGame(game)]);
}

async function gamesForVisitors(found: CatalogGame[]): Promise<[string, Game][]> {
  return (await visitorCatalogEntries(found)).map(({ source, game }) => [source.id, game]);
}

async function gamesFromCopy(found: CatalogGame[], member: boolean): Promise<Map<string, Game>> {
  const [name, read] = cfBackend && !member ? (["catalog-visitor-games", gamesForVisitors] as const) : (["catalog-member-games", gamesForMembers] as const);
  let reading: Promise<[string, Game][]> | undefined;
  const games = new Map(await sharedCatalogRead(name, found.map(({ id, revision }) => [id, revision]), SHARED_CATALOG_GAMES, () => (reading = read(found))));
  const missing = found.filter(({ id }) => !games.has(id));
  if (missing.length) {
    const retried = await (reading ?? read(missing)).catch((error) => {
      if (!games.size) throw error;
      console.error("Catálogo sem os jogos que faltam na cópia:", error);
      return [];
    });
    for (const [id, game] of retried) games.set(id, game);
  }
  return games;
}

async function catalogEntries(query: string, found: CatalogGame[], member: boolean): Promise<{ source: CatalogGame; game: Game }[]> {
  if (!found.length) return [];
  const games = member && query ? new Map(await gamesForMembers(found)) : await gamesFromCopy(found, member);
  return found.flatMap((source) => {
    const game = games.get(source.id);
    return game ? [{ source, game: member ? game : publicCatalogGame(game) }] : [];
  });
}

export async function readCatalogPage(
  query: string,
  options: SearchOptions,
  signedIn: boolean | Promise<boolean>,
): Promise<ExplorePage<Game>> {
  const member = await signedIn;
  const found = await searchCatalog(query, options, member);
  return {
    items: (await catalogEntries(query, found, member)).map(({ game }) => game),
    hasMore: options.limit !== undefined && found.length === options.limit,
  };
}

export async function readAnnouncedPage(
  options: { offset?: number; limit: number; announcedWithinDays?: number },
  signedIn: boolean | Promise<boolean>,
): Promise<ExplorePage<AnnouncedGame>> {
  const member = await signedIn;
  const found = await searchCatalog("", { ...options, sort: "announced" }, member);
  return {
    items: (await catalogEntries("", found, member)).flatMap(({ source, game }) => {
      const announcement = gameAnnouncement(source);
      return announcement ? [{ game, announcement }] : [];
    }),
    hasMore: found.length === options.limit,
  };
}

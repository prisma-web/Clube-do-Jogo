import type { CatalogGame } from "@clube/catalog-contracts";
import { CATALOG_GAME_COLUMNS } from "@clube-do-jogo/data";
import { catalog, productionLinks } from "./catalog";
import { projectCatalogGames } from "./catalog-projection";
import { publicCatalogGame } from "./public-catalog";
import { createVisitorClient } from "./supabase/server";
import type { Game } from "./types";
import { visitorGames } from "./visitor-catalog";

export async function visitorCatalogGames(found: CatalogGame[]): Promise<Game[]> {
  return visitorGames(found, await productionLinks(found.map(({ id }) => id)));
}

export async function visitorCatalogEntries(found: CatalogGame[]): Promise<{ source: CatalogGame; game: Game }[]> {
  const links = await productionLinks(found.map(({ id }) => id));
  return found.flatMap((source) => {
    const [game] = visitorGames([source], links);
    return game ? [{ source, game }] : [];
  });
}

async function catalogRecord(gameId: string) {
  const links = await productionLinks([gameId]);
  const link = links.find(({ game_id }) => game_id === gameId);
  if (!link && links.length) return null;
  const entry = await catalog.get(link?.catalog_id ?? gameId);
  return entry && { entry, links };
}

export async function visitorCatalogGame(gameId: string): Promise<Game | null> {
  const record = await catalogRecord(gameId);
  return (record && visitorGames([record.entry], record.links)[0]) ?? null;
}

export async function projectCatalogRecord(gameId: string): Promise<Game | null> {
  const record = await catalogRecord(gameId);
  const game = record && (await projectCatalogGames([record.entry])).find(({ id }) => id === gameId);
  return game ? publicCatalogGame(game) : null;
}

export async function publicClubGame(id: string) {
  const { data, error } = await createVisitorClient()
    .from("games")
    .select(CATALOG_GAME_COLUMNS)
    .eq("id", id)
    .is("custom_club_id", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

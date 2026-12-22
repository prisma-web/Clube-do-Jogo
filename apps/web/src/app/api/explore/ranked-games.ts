import { CATALOG_GAME_COLUMNS, type DataSupabaseClient } from "@clube-do-jogo/data";
import type { Game } from "@clube-do-jogo/domain";
import { visitorCatalogGame } from "@/lib/catalog-game";
import { publicCatalogGame } from "@/lib/public-catalog";

export async function readRankedGames(ids: readonly string[], db: DataSupabaseClient, fromCatalog: boolean): Promise<Game[]> {
  if (!ids.length) return [];
  if (fromCatalog) return (await Promise.all(ids.map(visitorCatalogGame))).filter((game) => game !== null);
  const { data, error } = await db.from("games").select(CATALOG_GAME_COLUMNS).in("id", ids).is("custom_club_id", null);
  if (error) throw error;
  return (data as unknown as Game[]).map(publicCatalogGame);
}

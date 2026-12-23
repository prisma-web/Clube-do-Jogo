import { CATALOG_GAME_COLUMNS, type DataSupabaseClient } from "@clube-do-jogo/data";
import type { Game } from "@clube-do-jogo/domain";
import { sharedCatalogRead } from "@/lib/catalog-cache";
import { visitorCatalogGamesById } from "@/lib/catalog-game";
import { publicCatalogGame, SHARED_CATALOG } from "@/lib/public-catalog";
import { createAdminClient } from "@/lib/supabase/admin";

async function readGames(ids: readonly string[], db: DataSupabaseClient): Promise<Game[]> {
  const { data, error } = await db.from("games").select(CATALOG_GAME_COLUMNS).in("id", ids).is("custom_club_id", null);
  if (error) throw error;
  return (data as unknown as Game[]).map(publicCatalogGame);
}

export async function readRankedGames(ids: readonly string[], db: DataSupabaseClient, fromCatalog: boolean): Promise<Game[]> {
  if (!ids.length) return [];
  if (fromCatalog) return visitorCatalogGamesById(ids);
  const service = createAdminClient();
  return service ? sharedCatalogRead("ranked-games", ids, SHARED_CATALOG, () => readGames(ids, service)) : readGames(ids, db);
}

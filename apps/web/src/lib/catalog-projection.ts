import type { Json } from "@clube-do-jogo/data";
import type { CatalogGame } from "@clube/catalog-contracts";
import { createAdminClient } from "./supabase/admin";
import type { Game } from "./types";

const PARALLEL_PROJECTIONS = 8;

export async function projectCatalogGames(games: CatalogGame[]): Promise<Game[]> {
  const admin = createAdminClient();
  if (!admin) throw new Error("Catalog projection unavailable");

  const project = async (game: CatalogGame): Promise<Game | null> => {
    const { data, error } = await admin.rpc("project_catalog_game", { payload: game as unknown as Json });
    if (error?.code === "23505") {
      console.warn(JSON.stringify({ event: "catalog_mapping_required", catalogId: game.id }));
      return null;
    }
    if (error) throw new Error("Catalog projection unavailable");
    return data as Game;
  };

  const projected: Array<Game | null> = [];
  for (let start = 0; start < games.length; start += PARALLEL_PROJECTIONS)
    projected.push(...(await Promise.all(games.slice(start, start + PARALLEL_PROJECTIONS).map(project))));
  return projected.filter((game) => game !== null);
}

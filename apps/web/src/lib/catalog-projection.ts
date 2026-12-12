import { isAbsentFunction, type Json } from "@clube-do-jogo/data";
import type { CatalogGame } from "@clube/catalog-contracts";
import { createAdminClient } from "./supabase/admin";
import type { Game } from "./types";

const PARALLEL_PROJECTIONS = 8;

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;
type ProjectedRow = { catalog_id: string; game: Game | null };

const mappingRequired = (catalogId: string) =>
  console.warn(JSON.stringify({ event: "catalog_mapping_required", catalogId }));

export async function projectCatalogGames(games: CatalogGame[]): Promise<Game[]> {
  if (!games.length) return [];
  const admin = createAdminClient();
  if (!admin) throw new Error("Catalog projection unavailable");
  const { data, error } = await admin.rpc("project_catalog_games", { payloads: games as unknown as Json });
  if (isAbsentFunction(error)) return projectEach(admin, games);
  if (error) throw new Error("Catalog projection unavailable");
  const projected = new Map(((data || []) as unknown as ProjectedRow[]).map((row) => [row.catalog_id, row.game]));
  return games.flatMap((game) => {
    const found = projected.get(game.id);
    if (found) return [found];
    mappingRequired(game.id);
    return [];
  });
}

async function projectEach(admin: AdminClient, games: CatalogGame[]): Promise<Game[]> {
  const project = async (game: CatalogGame): Promise<Game | null> => {
    const { data, error } = await admin.rpc("project_catalog_game", { payload: game as unknown as Json });
    if (error?.code === "23505") {
      mappingRequired(game.id);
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

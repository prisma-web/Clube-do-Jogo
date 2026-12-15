import { isAbsentFunction, type Json } from "@clube-do-jogo/data";
import type { CatalogGame } from "@clube/catalog-contracts";
import { createAdminClient } from "./supabase/admin";
import type { Game } from "./types";

const PARALLEL_PROJECTIONS = 8;

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;
type ProjectedRow = { catalog_id: string; game: Game | null };

const mappingRequired = (catalogId: string) =>
  console.warn(JSON.stringify({ event: "catalog_mapping_required", catalogId }));

export interface ProjectedCatalogGame {
  source: CatalogGame;
  game: Game;
}

export async function projectCatalogGames(games: CatalogGame[]): Promise<Game[]> {
  return (await projectCatalogEntries(games)).map(({ game }) => game);
}

export async function projectCatalogEntries(games: CatalogGame[]): Promise<ProjectedCatalogGame[]> {
  if (!games.length) return [];
  const admin = createAdminClient();
  if (!admin) throw new Error("Catalog projection unavailable");
  const { data, error } = await admin.rpc("project_catalog_games", { payloads: games as unknown as Json });
  const projected = isAbsentFunction(error)
    ? await projectEach(admin, games)
    : error
      ? null
      : new Map(((data || []) as unknown as ProjectedRow[]).map((row) => [row.catalog_id, row.game]));
  if (!projected) throw new Error("Catalog projection unavailable");
  return games.flatMap((source) => {
    const game = projected.get(source.id);
    if (game) return [{ source, game }];
    mappingRequired(source.id);
    return [];
  });
}

async function projectEach(admin: AdminClient, games: CatalogGame[]): Promise<Map<string, Game | null>> {
  const project = async (game: CatalogGame): Promise<Game | null> => {
    const { data, error } = await admin.rpc("project_catalog_game", { payload: game as unknown as Json });
    if (error?.code === "23505") return null;
    if (error) throw new Error("Catalog projection unavailable");
    return data as Game;
  };
  const projected = new Map<string, Game | null>();
  for (let start = 0; start < games.length; start += PARALLEL_PROJECTIONS) {
    const batch = games.slice(start, start + PARALLEL_PROJECTIONS);
    const results = await Promise.all(batch.map(project));
    batch.forEach((game, index) => projected.set(game.id, results[index]));
  }
  return projected;
}

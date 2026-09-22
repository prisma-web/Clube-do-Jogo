import type { CatalogGame } from "@clube/catalog-contracts";
import type { Game } from "./types";

interface GameResolutionSource {
  existing: (id: string) => Promise<Game | null>;
  canonicalId: (id: string) => Promise<string | null>;
  catalog: (id: string) => Promise<CatalogGame | null>;
  project: (game: CatalogGame) => Promise<Game | null>;
  reportFailure: (error: unknown) => void;
}
type GameResolution =
  | { state: "ready"; game: Game; stale: boolean }
  | { state: "not_found" | "unavailable" | "identity_conflict" };

/** Preserve game IDs/backlogs; refresh only through the existing revision-aware projection. */
export async function resolveCatalogGame(
  id: string,
  source: GameResolutionSource,
): Promise<GameResolution> {
  // Read under the caller's RLS before attempting any service-role catalog projection.
  const existing = await source.existing(id);
  try {
    const canonical = (await source.canonicalId(id)) || id;
    const candidate = await source.catalog(canonical);
    if (!candidate)
      return existing
        ? { state: "ready", game: existing, stale: true }
        : { state: "not_found" };
    const projected = await source.project(candidate);
    if (!projected)
      return existing
        ? { state: "ready", game: existing, stale: true }
        : { state: "identity_conflict" };
    return { state: "ready", game: projected, stale: false };
  } catch (error) {
    source.reportFailure(error);
    return existing
      ? { state: "ready", game: existing, stale: true }
      : { state: "unavailable" };
  }
}

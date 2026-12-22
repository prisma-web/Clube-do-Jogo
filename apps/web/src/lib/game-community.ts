import { GAME_COMMUNITY_MAX_OFFSET, isAbsentFunction, type ApiSearchParams, type DatabasePort } from "@clube-do-jogo/data";
import { uuidPattern } from "@clube/catalog-contracts";
import type { ExplorePage } from "@clube-do-jogo/domain";
import { contractJson, identityRoute } from "./api-route";
import { WorkerKeysUnavailableError } from "./request-identity";
import { visitorOnCloudflare } from "./request-user";
import { catalogCacheControl, sharedCatalogVisitor } from "./public-catalog";
import { createClient, createVisitorClient } from "./supabase/server";

type Section = "gameReviews" | "gameLists";

const NOTHING = { items: [], hasMore: false };

function pageOffset(params: ApiSearchParams<Section>): number | null {
  const offset = Number(params.get("offset") ?? 0);
  return Number.isInteger(offset) && offset >= 0 && offset <= GAME_COMMUNITY_MAX_OFFSET ? offset : null;
}

export function gameCommunityRoute<T>(
  read: (db: DatabasePort, gameId: string, offset: number) => Promise<ExplorePage<T>>,
  readVisitorCopy: (gameId: string, offset: number) => Promise<ExplorePage<T> | null>,
  failure: string,
) {
  const json = contractJson<Section>();
  return identityRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const offset = pageOffset(new URL(request.url).searchParams);
    if (!uuidPattern.test(id) || offset === null) return json({ error: "Pedido inválido." }, { status: 400 });
    const visitor = sharedCatalogVisitor(request);
    if (await visitorOnCloudflare()) {
      const copy = await readVisitorCopy(id.toLowerCase(), offset);
      return json((copy ?? NOTHING) as ExplorePage<never>, { headers: { "Cache-Control": catalogCacheControl(visitor && copy !== null) } });
    }
    try {
      const page = await read(visitor ? createVisitorClient() : await createClient(), id, offset);
      return json(page as ExplorePage<never>, { headers: { "Cache-Control": catalogCacheControl(visitor) } });
    } catch (error) {
      if (error instanceof WorkerKeysUnavailableError) throw error;
      const headers = { "Cache-Control": catalogCacheControl(false) };
      if (isAbsentFunction(error as { code?: string } | null)) return json(NOTHING, { headers });
      console.error(failure, error);
      return json({ error: failure }, { status: 503, headers });
    }
  });
}

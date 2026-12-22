import { uuidPattern } from "@clube/catalog-contracts";
import { identityRoute } from "@/lib/api-route";
import { projectCatalogRecord, publicClubGame, visitorCatalogGame } from "@/lib/catalog-game";
import { cfBackend } from "@/lib/cf-backend";
import { SHARED_GAME_CACHE_CONTROL, sharedCatalogVisitor } from "@/lib/public-catalog";
import { visitorOnCloudflare } from "@/lib/request-user";
import { createClient, createVisitorClient } from "@/lib/supabase/server";

const PRIVATE = { "Cache-Control": "private, no-store" };

export const GET = identityRoute(async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!uuidPattern.test(id))
    return Response.json({ error: "Jogo inválido." }, { status: 400, headers: PRIVATE });
  const visitor = await visitorOnCloudflare();
  try {
    const game = visitor
      ? await visitorCatalogGame(id)
      : ((await publicClubGame(cfBackend ? await createClient() : createVisitorClient(), id)) ?? (cfBackend && (await projectCatalogRecord(id))));
    if (!game)
      return Response.json({ error: "Jogo não encontrado." }, { status: 404, headers: PRIVATE });
    return Response.json(game, {
      headers: {
        "Cache-Control": sharedCatalogVisitor(request)
          ? SHARED_GAME_CACHE_CONTROL
          : PRIVATE["Cache-Control"],
      },
    });
  } catch {
    return Response.json(
      { error: "Jogo temporariamente indisponível." },
      { status: 503, headers: PRIVATE },
    );
  }
});

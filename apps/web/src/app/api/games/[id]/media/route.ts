import { identityRoute } from "@/lib/api-route";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { catalog } from "@/lib/catalog";
import { uuidPattern } from "@clube/catalog-contracts";
export const POST = identityRoute(async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!uuidPattern.test(id))
    return Response.json({ error: "Jogo inválido." }, { status: 400 });
  const db = await createClient();
  const claims = await getRequestClaims(db);
  if (!claims)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  try {
    const { data: link } = await db
      .from("catalog_game_links")
      .select("catalog_id")
      .eq("game_id", id)
      .maybeSingle();
    const canonicalId = link?.catalog_id || id;
    const game = await catalog.get(canonicalId);
    if (game)
      return Response.json({
        ...game,
        id,
        image_url: game.image_url || "/game-placeholder.svg",
      });
    const state = await catalog.request(canonicalId);
    return Response.json(
      { state },
      { status: state === "not_allowed" ? 404 : 202 },
    );
  } catch {
    return Response.json(
      { error: "Catálogo temporariamente indisponível." },
      { status: 503 },
    );
  }
});

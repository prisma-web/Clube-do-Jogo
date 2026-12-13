import { CATALOG_GAME_COLUMNS } from "@clube-do-jogo/data";
import { uuidPattern } from "@clube/catalog-contracts";
import { createVisitorClient } from "@/lib/supabase/server";
import { SHARED_GAME_CACHE_CONTROL, sharedCatalogVisitor } from "@/lib/public-catalog";

const PRIVATE = { "Cache-Control": "private, no-store" };

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!uuidPattern.test(id))
    return Response.json({ error: "Jogo inválido." }, { status: 400, headers: PRIVATE });
  try {
    const { data, error } = await createVisitorClient()
      .from("games")
      .select(CATALOG_GAME_COLUMNS)
      .eq("id", id)
      .is("custom_club_id", null)
      .maybeSingle();
    if (error) throw error;
    if (!data)
      return Response.json({ error: "Jogo não encontrado." }, { status: 404, headers: PRIVATE });
    return Response.json(data, {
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
}

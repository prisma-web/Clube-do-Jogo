import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import { visitorCatalogGame } from "@/lib/catalog-game";
import { visitorOnCloudflare } from "@/lib/request-user";
import { createClient } from "@/lib/supabase/server";
import {
  findIGDBGameIdByTitle,
  getGameMugshotsByIGDBId,
  isIGDBConfigured,
} from "@/lib/igdb-characters";

async function clubGame(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("games")
    .select("igdb_id, title, custom_club_id")
    .eq("id", id)
    .maybeSingle();
  return error ? null : data;
}

export const GET = identityRoute(async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const game = (await visitorOnCloudflare()) ? await visitorCatalogGame(id).catch(() => null) : await clubGame(id);
  if (!game)
    return NextResponse.json({ error: "Jogo não encontrado." }, { status: 404 });
  if (game.custom_club_id) return NextResponse.json({ mugshots: [] });
  if (!isIGDBConfigured()) return NextResponse.json({ mugshots: [] });

  try {
    const igdbId = game.igdb_id ?? (await findIGDBGameIdByTitle(game.title));
    if (!igdbId) return NextResponse.json({ mugshots: [] });
    return NextResponse.json(
      { mugshots: await getGameMugshotsByIGDBId(igdbId) },
      { headers: { "Cache-Control": "private, max-age=3600" } },
    );
  } catch (value) {
    console.error("Erro ao buscar mugshots do jogo:", value);
    return NextResponse.json({ mugshots: [] });
  }
});

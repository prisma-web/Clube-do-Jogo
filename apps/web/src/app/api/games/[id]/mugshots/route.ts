import { NextResponse } from "next/server";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import {
  findIGDBGameIdByTitle,
  getGameMugshotsByIGDBId,
  isIGDBConfigured,
} from "@/lib/igdb-characters";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createClient();
  const claims = await getRequestClaims(supabase);
  if (!claims)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const { data: game, error } = await supabase
    .from("games")
    .select("igdb_id, title, custom_club_id")
    .eq("id", id)
    .maybeSingle();
  if (error || !game)
    return NextResponse.json({ error: "Jogo não encontrado." }, { status: 404 });
  // A club custom game's title is private to the club: never send it to IGDB.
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
}

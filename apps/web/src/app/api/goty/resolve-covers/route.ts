import { GOTY_2026_EDITION_YEAR } from "@clube-do-jogo/domain";
import { identityRoute } from "@/lib/api-route";
import { catalog } from "@/lib/catalog";
import { projectCatalogGames } from "@/lib/catalog-projection";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getRequestClaims } from "@/lib/supabase/server";

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/gi, " ").toLowerCase().trim();
}

export const POST = identityRoute(async function POST(request: Request) {
  const supabase = await createClient();
  if (!(await getRequestClaims(supabase)))
    return Response.json({ error: "Entre na sua conta para continuar." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return Response.json({ error: "Catálogo temporariamente indisponível." }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as { limit?: number; offset?: number; editionYear?: number };
  const maxQueries = Math.max(1, Math.min(30, Number(body.limit) || 20));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const editionYear = Number(body.editionYear) || GOTY_2026_EDITION_YEAR;

  const { data: nominees, error } = await supabase
    .from("goty_nominees")
    .select("id, game_query, igdb_id, game_id")
    .eq("edition_year", editionYear)
    .is("image_url", null)
    .not("game_query", "is", null);
  if (error) return Response.json({ error: "Não foi possível ler os indicados." }, { status: 500 });

  const byQuery = new Map<string, NonNullable<typeof nominees>>();
  for (const row of nominees || []) byQuery.set(row.game_query!, [...(byQuery.get(row.game_query!) || []), row]);
  const batch = Array.from(byQuery.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(offset, offset + maxQueries);

  let updated = 0;
  let unmatched = 0;
  try {
    for (const [title, rows] of batch) {
      const hit = (await catalog.search(title, { limit: 5 })).find(
        (game) => normalize(game.title) === normalize(title) && game.image_url,
      );
      if (!hit) {
        unmatched += 1;
        continue;
      }
      const [game] = await projectCatalogGames([hit]);
      if (!game?.image_url) {
        unmatched += 1;
        continue;
      }
      for (const row of rows) {
        const { error: writeError } = await admin
          .from("goty_nominees")
          .update({ image_url: game.image_url, igdb_id: row.igdb_id ?? game.igdb_id ?? null, game_id: row.game_id ?? game.id })
          .eq("id", row.id)
          .is("image_url", null);
        if (!writeError) updated += 1;
      }
    }
  } catch {
    return Response.json({ error: "Catálogo temporariamente indisponível." }, { status: 503 });
  }
  return Response.json({
    updated,
    unmatched,
    next: offset + unmatched,
    remaining: Math.max(0, byQuery.size - offset - batch.length),
  });
});

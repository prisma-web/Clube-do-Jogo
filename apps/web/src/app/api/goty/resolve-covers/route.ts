import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { GOTY_2026_EDITION_YEAR } from "@clube-do-jogo/domain";
import { catalog } from "@/lib/catalog";
import { projectCatalogGames } from "@/lib/catalog-projection";
import { createClient, getRequestClaims } from "@/lib/supabase/server";

// Fills the empty covers of GOTY nominees from the club catalog, a batch of titles per call.
// Only exact title matches count (a nominee "Pragmata" never takes another game's cover), and
// update_goty_nominee_cover writes only empty columns, for members of the edition's club.

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/gi, " ").toLowerCase().trim();
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!(await getRequestClaims(supabase)))
    return Response.json({ error: "Entre na sua conta para continuar." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { limit?: number; offset?: number; editionYear?: number };
  const maxQueries = Math.max(1, Math.min(30, Number(body.limit) || 20));
  // Titles the catalog does not have stay empty; the caller walks past them with `offset`.
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const editionYear = Number(body.editionYear) || GOTY_2026_EDITION_YEAR;

  const { data: nominees, error } = await supabase
    .from("goty_nominees")
    .select("id, game_query")
    .eq("edition_year", editionYear)
    .is("image_url", null)
    .not("game_query", "is", null);
  if (error) return Response.json({ error: "Não foi possível ler os indicados." }, { status: 500 });

  const byQuery = new Map<string, string[]>();
  for (const row of (nominees || []) as Array<{ id: string; game_query: string }>)
    byQuery.set(row.game_query, [...(byQuery.get(row.game_query) || []), row.id]);
  const batch = Array.from(byQuery.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(offset, offset + maxQueries);

  let updated = 0;
  let unmatched = 0;
  try {
    for (const [title, ids] of batch) {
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
      for (const id of ids) {
        const { error: rpcError } = await supabase.rpc("update_goty_nominee_cover", rpcArgsWithNulls<"update_goty_nominee_cover">({
          target_nominee_id: id,
          next_image_url: game.image_url,
          next_igdb_id: game.igdb_id ?? null,
          next_game_id: game.id,
        }));
        if (!rpcError) updated += 1;
      }
    }
  } catch {
    return Response.json({ error: "Catálogo temporariamente indisponível." }, { status: 503 });
  }
  // `next`: the offset of the next batch (titles updated here leave the list, the unmatched stay).
  return Response.json({
    updated,
    unmatched,
    next: offset + unmatched,
    remaining: Math.max(0, byQuery.size - offset - batch.length),
  });
}

import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { catalog } from "@/lib/catalog";
import { projectCatalogGames } from "@/lib/catalog-projection";
import { publicCatalogGame } from "@/lib/public-catalog";
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (q.length < 2 || q.length > 120)
    return Response.json(
      { error: "Busque entre 2 e 120 caracteres." },
      { status: 400 },
    );
  const db = await createClient();
  // Signed out is allowed (the proxy limits it per address): catalog columns only.
  const claims = await getRequestClaims(db);
  try {
    const games = await projectCatalogGames(await catalog.search(q));
    return Response.json(claims ? games : games.map(publicCatalogGame), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json(
      { error: "Catálogo temporariamente indisponível." },
      { status: 503 },
    );
  }
}

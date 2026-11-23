import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { catalog } from "@/lib/catalog";
import { projectCatalogGames } from "@/lib/catalog-projection";
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (q.length < 2 || q.length > 120)
    return Response.json(
      { error: "Busque entre 2 e 120 caracteres." },
      { status: 400 },
    );
  const db = await createClient();
  const claims = await getRequestClaims(db);
  if (!claims)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  try {
    return Response.json(await projectCatalogGames(await catalog.search(q)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json(
      { error: "Catálogo temporariamente indisponível." },
      { status: 503 },
    );
  }
}

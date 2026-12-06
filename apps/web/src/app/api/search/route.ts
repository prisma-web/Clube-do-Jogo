import { isSearchableQuery, normalizeSearchQuery } from "@clube-do-jogo/data";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { readCatalogPage } from "@/lib/catalog-page";
export async function GET(request: Request) {
  const q = normalizeSearchQuery(new URL(request.url).searchParams.get("q"));
  if (!isSearchableQuery(q))
    return Response.json(
      { error: "Busque entre 2 e 120 caracteres." },
      { status: 400 },
    );
  const db = await createClient();
  const claims = await getRequestClaims(db);
  try {
    const { items } = await readCatalogPage(q, {}, Boolean(claims));
    return Response.json(items, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json(
      { error: "Catálogo temporariamente indisponível." },
      { status: 503 },
    );
  }
}

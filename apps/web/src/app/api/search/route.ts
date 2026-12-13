import { isSearchableQuery, normalizeSearchQuery } from "@clube-do-jogo/data";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { readCatalogPage } from "@/lib/catalog-page";
import { catalogCacheControl } from "@/lib/public-catalog";
export async function GET(request: Request) {
  const q = normalizeSearchQuery(new URL(request.url).searchParams.get("q"));
  if (!isSearchableQuery(q))
    return Response.json(
      { error: "Busque entre 2 e 120 caracteres." },
      { status: 400 },
    );
  const db = await createClient();
  try {
    const signedIn = getRequestClaims(db).then(Boolean);
    const { items } = await readCatalogPage(q, {}, signedIn);
    return Response.json(items, {
      headers: { "Cache-Control": catalogCacheControl(request, !(await signedIn)) },
    });
  } catch {
    return Response.json(
      { error: "Catálogo temporariamente indisponível." },
      { status: 503 },
    );
  }
}

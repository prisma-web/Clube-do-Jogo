import { isSearchableQuery, normalizeSearchQuery } from "@clube-do-jogo/data";
import { identityRoute } from "@/lib/api-route";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { readCatalogPage } from "@/lib/catalog-page";
import { catalogCacheControl, sharedCatalogVisitor } from "@/lib/public-catalog";
export const GET = identityRoute(async function GET(request: Request) {
  const q = normalizeSearchQuery(new URL(request.url).searchParams.get("q"));
  if (!isSearchableQuery(q))
    return Response.json(
      { error: "Busque entre 2 e 120 caracteres." },
      { status: 400 },
    );
  const visitor = sharedCatalogVisitor(request);
  const signedIn = visitor ? false : getRequestClaims(await createClient()).then(Boolean);
  try {
    const { items } = await readCatalogPage(q, {}, signedIn);
    return Response.json(items, {
      headers: { "Cache-Control": catalogCacheControl(visitor) },
    });
  } catch {
    return Response.json(
      { error: "Catálogo temporariamente indisponível." },
      { status: 503 },
    );
  }
});

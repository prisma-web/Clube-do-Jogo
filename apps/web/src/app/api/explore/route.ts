import { contractJson, identityRoute } from "@/lib/api-route";
import { readExploreHome } from "@/lib/explore-home";
import { catalogCacheControl, sharedCatalogVisitor } from "@/lib/public-catalog";
import { createClient, createVisitorClient, getRequestClaims } from "@/lib/supabase/server";

const json = contractJson<"exploreHome">();

export const GET = identityRoute(async function GET(request: Request) {
  const visitor = sharedCatalogVisitor(request);
  const db = visitor ? createVisitorClient() : await createClient();
  const found = await readExploreHome(db, visitor ? false : getRequestClaims(db).then(Boolean));
  if (!found) return json({ error: "Não foi possível carregar o Início." }, { status: 503 });
  return json(found.home, { headers: { "Cache-Control": catalogCacheControl(visitor && found.complete) } });
});

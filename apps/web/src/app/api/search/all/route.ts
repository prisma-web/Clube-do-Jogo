import { isSearchableQuery, normalizeSearchQuery, searchLists, searchPeople } from "@clube-do-jogo/data";
import type { ExplorePage } from "@clube-do-jogo/domain";
import { contractJson, identityRoute } from "@/lib/api-route";
import { readCatalogPage } from "@/lib/catalog-page";
import { cfBackend } from "@/lib/cf-backend";
import { createClient, getRequestClaims } from "@/lib/supabase/server";
import { searchVisitorCommunity } from "@/lib/visitor-community";

const json = contractJson<"searchAll">();
const GAMES = 6;
const OTHERS = 4;

async function orEmpty<T>(section: string, page: Promise<ExplorePage<T>>): Promise<ExplorePage<T>> {
  try {
    return await page;
  } catch (error) {
    console.error(`Busca em tudo sem ${section}:`, error);
    return { items: [], hasMore: false };
  }
}

export const GET = identityRoute(async function GET(request: Request) {
  const search = normalizeSearchQuery(new URL(request.url).searchParams.get("q"));
  if (!isSearchableQuery(search))
    return json({ error: "Busque entre 2 e 120 caracteres." }, { status: 400 });
  const db = await createClient();
  const signedIn = getRequestClaims(db).then(Boolean);
  const copy = cfBackend && !(await signedIn) ? searchVisitorCommunity(search, OTHERS) : null;
  const [games, lists, people] = await Promise.all([
    readCatalogPage(search, { limit: GAMES }, signedIn).catch(() => null),
    orEmpty("listas", copy ? copy.then((found) => found.lists) : searchLists(db, { search, limit: OTHERS })),
    orEmpty("pessoas", copy ? copy.then((found) => found.people) : searchPeople(db, { search, limit: OTHERS })),
  ]);
  if (!games) return json({ error: "Catálogo temporariamente indisponível." }, { status: 503 });
  return json({ games, lists, people }, { headers: { "Cache-Control": "private, no-store" } });
});

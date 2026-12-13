import { readCommunityHome } from "@clube-do-jogo/data";
import {
  withoutThinSections,
  type CommunityHome,
  type DiscoverSource,
  type Game,
} from "@clube-do-jogo/domain";
import { contractJson } from "@/lib/api-route";
import { readCatalogPage } from "@/lib/catalog-page";
import { catalogCacheControl, sharedCatalogVisitor } from "@/lib/public-catalog";
import { createClient, createVisitorClient, getRequestClaims } from "@/lib/supabase/server";

const json = contractJson<"exploreHome">();
const GAMES = 12;
const QUIET: CommunityHome = { posts: [], trending: [], reviews: [], lists: [], people: [] };

function failed(section: string) {
  return (error: unknown) => {
    console.error(`Explorar sem ${section}:`, error);
    return null;
  };
}

export async function GET(request: Request) {
  const visitor = sharedCatalogVisitor(request);
  const db = visitor ? createVisitorClient() : await createClient();
  const signedIn = visitor ? false : getRequestClaims(db).then(Boolean);
  const games = (sort: DiscoverSource): Promise<Game[] | null> =>
    readCatalogPage("", { sort, limit: GAMES }, signedIn).then((page) => page.items, failed(sort));
  const [community, recent, upcoming] = await Promise.all([
    readCommunityHome(db).catch(failed("comunidade")),
    games("recent"),
    games("anticipated"),
  ]);
  if (!community && !recent && !upcoming)
    return json({ error: "Não foi possível carregar o Início." }, { status: 503 });
  return json(
    withoutThinSections({ ...(community ?? QUIET), recent: recent ?? [], upcoming: upcoming ?? [] }),
    { headers: { "Cache-Control": catalogCacheControl(visitor && Boolean(community && recent && upcoming)) } },
  );
}

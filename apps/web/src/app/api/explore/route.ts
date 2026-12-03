import { readCommunityHome } from "@clube-do-jogo/data";
import {
  isWorthShowing,
  trendingFromCatalog,
  withoutThinSections,
  type CommunityHome,
  type DiscoverSource,
  type Game,
} from "@clube-do-jogo/domain";
import { contractJson } from "@/lib/api-route";
import { readCatalogPage } from "@/lib/catalog-page";
import { createClient, getRequestClaims } from "@/lib/supabase/server";

const json = contractJson<"exploreHome">();
const GAMES = 12;
const QUIET: CommunityHome = { posts: [], trending: [], reviews: [], lists: [], people: [] };

function failed(section: string) {
  return (error: unknown) => {
    console.error(`Explorar sem ${section}:`, error);
    return null;
  };
}

export async function GET() {
  const db = await createClient();
  const signedIn = Boolean(await getRequestClaims(db));
  const games = (sort: DiscoverSource): Promise<Game[] | null> =>
    readCatalogPage("", { sort, limit: GAMES }, signedIn).then((page) => page.items, failed(sort));
  const [community, recent, upcoming] = await Promise.all([
    readCommunityHome(db).catch(failed("comunidade")),
    games("recent"),
    games("anticipated"),
  ]);
  if (!community && !recent && !upcoming)
    return json({ error: "Não foi possível carregar o Explorar." }, { status: 503 });
  const home = community ?? QUIET;
  const trending = isWorthShowing("trending", home.trending)
    ? home.trending
    : trendingFromCatalog((await games("popular")) ?? []);
  return json(
    withoutThinSections({ ...home, trending, recent: recent ?? [], upcoming: upcoming ?? [] }),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

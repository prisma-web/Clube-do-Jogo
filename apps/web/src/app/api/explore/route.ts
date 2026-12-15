import { readCommunityHome } from "@clube-do-jogo/data";
import {
  ANNOUNCEMENT_WINDOW_DAYS,
  ANNOUNCEMENTS_HOME_LIMIT,
  withoutThinSections,
  type AnnouncedGame,
  type CommunityHome,
  type DiscoverSource,
  type Game,
} from "@clube-do-jogo/domain";
import { contractJson, identityRoute } from "@/lib/api-route";
import { readAnnouncedPage, readCatalogPage } from "@/lib/catalog-page";
import { cfBackend } from "@/lib/cf-backend";
import { catalogCacheControl, sharedCatalogVisitor } from "@/lib/public-catalog";
import { WorkerKeysUnavailableError } from "@/lib/request-identity";
import { createClient, createVisitorClient, getRequestClaims } from "@/lib/supabase/server";
import { readVisitorHome } from "@/lib/visitor-community";

const json = contractJson<"exploreHome">();
const GAMES = 12;
const QUIET: CommunityHome = { posts: [], trending: [], reviews: [], lists: [], people: [] };

function failed(section: string) {
  return (error: unknown) => {
    if (error instanceof WorkerKeysUnavailableError) throw error;
    console.error(`Explorar sem ${section}:`, error);
    return null;
  };
}

export const GET = identityRoute(async function GET(request: Request) {
  const visitor = sharedCatalogVisitor(request);
  const db = visitor ? createVisitorClient() : await createClient();
  const signedIn = visitor ? false : getRequestClaims(db).then(Boolean);
  const games = (sort: DiscoverSource): Promise<Game[] | null> =>
    readCatalogPage("", { sort, limit: GAMES }, signedIn).then((page) => page.items, failed(sort));
  const fromCopy = cfBackend !== null && !(await signedIn);
  const announcements: Promise<AnnouncedGame[] | null> = readAnnouncedPage(
    { limit: ANNOUNCEMENTS_HOME_LIMIT, announcedWithinDays: ANNOUNCEMENT_WINDOW_DAYS.home },
    signedIn,
  ).then((page) => page.items, failed("announced"));
  const [community, recent, upcoming, announced] = await Promise.all([
    (fromCopy ? readVisitorHome() : readCommunityHome(db)).catch(failed("comunidade")),
    games("recent"),
    games("anticipated"),
    announcements,
  ]);
  if (!community && !recent && !upcoming && !announced)
    return json({ error: "Não foi possível carregar o Início." }, { status: 503 });
  return json(
    withoutThinSections({ ...(community ?? QUIET), recent: recent ?? [], upcoming: upcoming ?? [], announced: announced ?? [] }),
    { headers: { "Cache-Control": catalogCacheControl(visitor && Boolean(community && recent && upcoming && announced)) } },
  );
});

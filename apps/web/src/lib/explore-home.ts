import { readCommunityHome, type DataSupabaseClient } from "@clube-do-jogo/data";
import {
  ANNOUNCEMENT_WINDOW_DAYS,
  ANNOUNCEMENTS_HOME_LIMIT,
  HOME_RANKED,
  homePayload,
  withFeatured,
  withoutThinSections,
  type AnnouncedGame,
  type CommunityHome,
  type DiscoverSource,
  type ExploreHome,
  type Game,
} from "@clube-do-jogo/domain";
import { readAnnouncedPage, readCatalogPage } from "@/lib/catalog-page";
import { cfBackend } from "@/lib/cf-backend";
import { readRankedGames } from "@/lib/ranked-games";
import { WorkerKeysUnavailableError } from "@/lib/request-identity";
import { readVisitorHome } from "@/lib/visitor-community";

const GAMES = 12;
const QUIET: CommunityHome = { posts: [], trending: [], reviews: [], lists: [], people: [] };

function failed(section: string) {
  return (error: unknown) => {
    if (error instanceof WorkerKeysUnavailableError) throw error;
    console.error(`Explorar sem ${section}:`, error);
    return null;
  };
}

export async function readExploreHome(
  db: DataSupabaseClient,
  signedIn: boolean | Promise<boolean>,
): Promise<{ home: ExploreHome; complete: boolean } | null> {
  const games = (sort: DiscoverSource): Promise<Game[] | null> =>
    readCatalogPage("", { sort, limit: GAMES }, signedIn).then((page) => page.items, failed(sort));
  const fromCopy = cfBackend !== null && !(await signedIn);
  const announcements: Promise<AnnouncedGame[] | null> = readAnnouncedPage(
    { limit: ANNOUNCEMENTS_HOME_LIMIT, announcedWithinDays: ANNOUNCEMENT_WINDOW_DAYS.home },
    signedIn,
  ).then((page) => page.items, failed("announced"));
  const readCommunity = (fromCopy ? readVisitorHome() : readCommunityHome(db)).catch(failed("comunidade"));
  const readRanked = readCommunity
    .then((found) => withoutThinSections({ ...(found ?? QUIET), recent: [], upcoming: [], announced: [] }).trending)
    .then((trending) => readRankedGames(trending.slice(0, HOME_RANKED).map(({ game }) => game.id), db, fromCopy))
    .catch(failed("destaque"));
  const [community, recent, upcoming, announced, ranked] = await Promise.all([
    readCommunity,
    games("recent"),
    games("anticipated"),
    announcements,
    readRanked,
  ]);
  if (!community && !recent && !upcoming && !announced) return null;
  const home = withoutThinSections({ ...(community ?? QUIET), recent: recent ?? [], upcoming: upcoming ?? [], announced: announced ?? [] });
  return {
    home: homePayload(withFeatured(home, ranked ?? [])),
    complete: Boolean(community && recent && upcoming && announced && ranked),
  };
}

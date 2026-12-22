import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { GAME_COMMUNITY_PAGE_SIZE, readCommunityHome, searchLists, searchPeople } from "@clube-do-jogo/data";
import type { CommunityHome, CommunityList, CommunityPerson, ExplorePage, GameReview } from "@clube-do-jogo/domain";
import { matchesSearch, searchKey } from "@clube-do-jogo/domain/search";
import { createVisitorClient } from "./supabase/server";
import { firstPages, readVisitorGameCommunity, type VisitorGameCommunity } from "./visitor-game-community";

const REFRESH_SECONDS = 60 * 60;
const PAGE_SIZE = 40;
const ATTEMPTS = 2;

interface VisitorCommunity {
  home: CommunityHome;
  lists: CommunityList[];
  people: CommunityPerson[];
}

async function twice<T>(read: () => Promise<T>, failure: string): Promise<T | null> {
  for (let attempt = 1; ; attempt += 1)
    try {
      return await read();
    } catch (error) {
      if (attempt < ATTEMPTS) continue;
      console.error(failure, error);
      return null;
    }
}

const readCommunity = () =>
  twice<VisitorCommunity>(async () => {
    const db = createVisitorClient();
    const [home, lists, people] = await Promise.all([
      readCommunityHome(db),
      firstPages(PAGE_SIZE, (offset) => searchLists(db, { offset, limit: PAGE_SIZE })),
      firstPages(PAGE_SIZE, (offset) => searchPeople(db, { offset, limit: PAGE_SIZE })),
    ]);
    return { home, lists, people };
  }, "Catálogo sem conta sem a comunidade até a próxima hora:");

const readGames = () => twice(readVisitorGameCommunity, "Página do jogo sem conta sem resenhas e listas até a próxima hora:");

interface Copies {
  period: number;
  community: Promise<VisitorCommunity | null>;
  games: Promise<VisitorGameCommunity | null>;
}

let held: Copies | null = null;

function hourlyCopies(): Copies {
  const period = Math.floor(Date.now() / 1000 / REFRESH_SECONDS);
  const hourly = <T>(name: string, read: () => Promise<T>) => unstable_cache(read, [name, String(period)], { revalidate: REFRESH_SECONDS })();
  if (held?.period !== period) {
    const copies = { period, community: hourly("visitor-community", readCommunity), games: hourly("visitor-game-community", readGames) };
    after(() => Promise.allSettled([copies.community, copies.games]));
    held = copies;
  }
  return held;
}

const visitorCommunity = () => hourlyCopies().community;

const gamePage = <T>(items: T[], offset: number): ExplorePage<T> => ({
  items: items.slice(offset, offset + GAME_COMMUNITY_PAGE_SIZE),
  hasMore: items.length > offset + GAME_COMMUNITY_PAGE_SIZE,
});

export async function readVisitorGameReviews(gameId: string, offset: number): Promise<ExplorePage<GameReview> | null> {
  const games = await hourlyCopies().games;
  return games && gamePage(games.reviews[gameId] ?? [], offset);
}

export async function readVisitorGameLists(gameId: string, offset: number): Promise<ExplorePage<CommunityList> | null> {
  const games = await hourlyCopies().games;
  return games && gamePage(games.lists.filter((list) => list.games.includes(gameId)).map(({ card }) => card), offset);
}

export async function readVisitorHome(): Promise<CommunityHome | null> {
  return (await visitorCommunity())?.home ?? null;
}

const bestFirst = <T>(items: T[], best: (item: T) => boolean) => [...items.filter(best), ...items.filter((item) => !best(item))];

const firstPage = <T>(items: T[], limit: number): ExplorePage<T> => ({ items: items.slice(0, limit), hasMore: items.length > limit });

export async function searchVisitorCommunity(search: string, limit: number) {
  const { lists, people } = (await visitorCommunity()) ?? { lists: [], people: [] };
  const name = searchKey(search);
  const foundLists = lists.filter(({ list, user }) => matchesSearch([list.title, list.description, user.name].join(" "), search));
  const foundPeople = people.filter((person) => matchesSearch(person.name, search));
  return {
    lists: firstPage(bestFirst(foundLists, ({ list }) => matchesSearch(list.title, search)), limit),
    people: firstPage(bestFirst(foundPeople, (person) => searchKey(person.name).startsWith(name)), limit),
  };
}

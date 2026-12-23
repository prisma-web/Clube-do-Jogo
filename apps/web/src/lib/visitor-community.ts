import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { GAME_COMMUNITY_PAGE_SIZE, readCommunityHome, searchPeople } from "@clube-do-jogo/data";
import type { CommunityHome, CommunityList, CommunityPerson, ExplorePage, GameReview, ListSortOrder } from "@clube-do-jogo/domain";
import { matchesSearch, searchKey } from "@clube-do-jogo/domain/search";
import { firstPages, readVisitorGameCommunity, serviceReader, type VisitorList } from "./visitor-game-community";

const REFRESH_SECONDS = 60 * 60;
const RETRY_MS = 10 * 60_000;
const PAGE_SIZE = 40;
const ATTEMPTS = 2;

interface VisitorCommunity {
  home: CommunityHome;
  people: CommunityPerson[];
}

async function twice<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1)
    try {
      return await read();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
    }
}

async function readCommunity(): Promise<VisitorCommunity> {
  const db = serviceReader();
  const [home, people] = await Promise.all([
    readCommunityHome(db),
    firstPages(PAGE_SIZE, (offset) => searchPeople(db, { offset, limit: PAGE_SIZE })),
  ]);
  return { home, people };
}

function hourlyCopy<T>(name: string, read: () => Promise<T>, failure: string): () => Promise<T | null> {
  let held: { period: number; retryAt: number; value: Promise<T | null> } | null = null;
  return () => {
    const period = Math.floor(Date.now() / 1000 / REFRESH_SECONDS);
    if (held?.period === period && Date.now() < held.retryAt) return held.value;
    const stored = unstable_cache(() => twice(read), [name, String(period)], { revalidate: REFRESH_SECONDS });
    const copy = {
      period,
      retryAt: Infinity,
      value: stored().catch((error: unknown) => {
        console.error(failure, error);
        copy.retryAt = Date.now() + RETRY_MS;
        return null;
      }),
    };
    after(() => copy.value);
    held = copy;
    return copy.value;
  };
}

const communityCopy = hourlyCopy("visitor-home", readCommunity, "Catálogo sem conta sem a comunidade por alguns minutos:");
const gamesCopy = hourlyCopy("visitor-game-community-kinds", readVisitorGameCommunity, "Sem conta, sem as resenhas dos jogos e as listas por alguns minutos:");

const hourlyCopies = () => ({ community: communityCopy(), games: gamesCopy() });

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
  return (await hourlyCopies().community)?.home ?? null;
}

const bestFirst = <T>(items: T[], best: (item: T) => boolean) => [...items.filter(best), ...items.filter((item) => !best(item))];

export interface PageRange {
  offset: number;
  limit: number;
}

const pageOf = <T>(items: T[], { offset, limit }: PageRange): ExplorePage<T> => ({ items: items.slice(offset, offset + limit), hasMore: items.length > offset + limit });

export interface VisitorListSearch extends PageRange {
  search: string;
  genre?: number;
  year?: number;
  sort: ListSortOrder;
}

const hasGame = (list: VisitorList, genre?: number, year?: number) =>
  list.kinds.some((kind) => (genre === undefined || kind.genres.includes(genre)) && (year === undefined || kind.year === year));

export async function searchVisitorLists({ search, genre, year, sort, ...range }: VisitorListSearch): Promise<ExplorePage<CommunityList> | null> {
  const copy = await hourlyCopies().games;
  if (!copy) return null;
  const found = copy.lists
    .filter((list) => hasGame(list, genre, year))
    .map(({ card }) => card)
    .filter(({ list, user }) => !search || matchesSearch([list.title, list.description, user.name].join(" "), search));
  if (sort === "size") found.sort((a, b) => b.list.item_count - a.list.item_count);
  return pageOf(search ? bestFirst(found, ({ list }) => matchesSearch(list.title, search)) : found, range);
}

export async function searchVisitorPeople(search: string, range: PageRange): Promise<ExplorePage<CommunityPerson> | null> {
  const copy = await hourlyCopies().community;
  if (!copy) return null;
  if (!search) return pageOf(copy.people, range);
  const name = searchKey(search);
  const found = copy.people.filter((person) => matchesSearch(person.name, search));
  return pageOf(bestFirst(found, (person) => searchKey(person.name).startsWith(name)), range);
}

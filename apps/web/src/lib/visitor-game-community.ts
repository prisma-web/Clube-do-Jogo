import { readGameLists, readGameReviews, type DatabasePort } from "@clube-do-jogo/data";
import type { CommunityList, ExplorePage, GameReview } from "@clube-do-jogo/domain";
import { gameGenreFilters } from "@clube-do-jogo/domain/catalog-taxonomy";
import { createAdminClient } from "./supabase/admin";

const PAGE_SIZE = 24;
const MOST_PAGES = 5;
const MOST_REVIEWS = 1000;
const MOST_LISTS = 200;
const MOST_GAMES = 200;
const PEOPLE_AT_ONCE = 100;
const READS_AT_ONCE = 10;

export interface VisitorList {
  card: CommunityList;
  games: string[];
  kinds: Array<{ genres: number[]; year: number | null }>;
}

export interface VisitorGameCommunity {
  reviews: Record<string, GameReview[]>;
  lists: VisitorList[];
}

export function serviceReader(): DatabasePort {
  const db = createAdminClient();
  if (!db) throw new Error("The server has no token for the Neon Data API");
  return db;
}

export async function firstPages<T>(size: number, read: (offset: number) => Promise<ExplorePage<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const found = await read(page * size);
    items.push(...found.items);
    if (!found.hasMore) break;
  }
  return items;
}

async function eachOf<T, R>(items: readonly T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += READS_AT_ONCE)
    results.push(...(await Promise.all(items.slice(start, start + READS_AT_ONCE).map(read))));
  return results;
}

function gameKinds(games: ReadonlyArray<{ genres: string[] | null; release_year: number | null }>): VisitorList["kinds"] {
  const kinds = games.map(({ genres, release_year }) => ({ genres: [...new Set(gameGenreFilters(genres).map(Number))].sort((a, b) => a - b), year: release_year }));
  return [...new Map(kinds.map((kind) => [JSON.stringify(kind), kind])).values()];
}

async function gamesToAsk(db: DatabasePort) {
  const [reviews, lists] = await Promise.all([
    db.from("game_logs").select("game_id").eq("visibility", "public").not("review", "is", null).order("created_at", { ascending: false }).limit(MOST_REVIEWS).retry(false),
    db
      .from("game_lists")
      .select("id, game_list_items(game_id, games!inner(custom_club_id, genres, release_year))")
      .eq("visibility", "public")
      .is("game_list_items.games.custom_club_id", null)
      .order("updated_at", { ascending: false })
      .limit(MOST_LISTS)
      .retry(false),
  ]);
  if (reviews.error) throw reviews.error;
  if (lists.error) throw lists.error;
  const listGames = lists.data
    .map((list) => ({ id: list.id, games: list.game_list_items.map(({ game_id }) => game_id), kinds: gameKinds(list.game_list_items.map(({ games }) => games)) }))
    .filter(({ games }) => games.length);
  return { reviewed: [...new Set(reviews.data.map(({ game_id }) => game_id))].slice(0, MOST_GAMES), listGames };
}

async function liveAccounts(db: DatabasePort, people: readonly string[]): Promise<Set<string>> {
  const groups: string[][] = [];
  for (let start = 0; start < people.length; start += PEOPLE_AT_ONCE) groups.push(people.slice(start, start + PEOPLE_AT_ONCE));
  const found = await eachOf(groups, async (ids) => {
    const { data, error } = await db.from("profiles").select("id").in("id", ids).filter("deleted_at", "is", null).retry(false);
    if (error) throw error;
    return data.map(({ id }) => id);
  });
  return new Set(found.flat());
}

export async function readVisitorGameCommunity(): Promise<VisitorGameCommunity> {
  const db = serviceReader();
  const { reviewed, listGames } = await gamesToAsk(db);
  const [reviews, cards] = await Promise.all([
    eachOf(reviewed, (game) => firstPages(PAGE_SIZE, (offset) => readGameReviews(db, game, offset, PAGE_SIZE))),
    eachOf([...new Set(listGames.map(({ games }) => games[0]))], (game) => firstPages(PAGE_SIZE, (offset) => readGameLists(db, game, offset, PAGE_SIZE))),
  ]);
  const cardOf = new Map(cards.flat().map((card) => [card.list.id, card]));
  const live = await liveAccounts(db, [...new Set([...reviews.flat(), ...cardOf.values()].map(({ user }) => user.id))]);
  return {
    reviews: Object.fromEntries(reviewed.map((game, index) => [game, reviews[index].filter(({ user }) => live.has(user.id))])),
    lists: listGames.flatMap(({ id, games, kinds }) => {
      const card = cardOf.get(id);
      return card && live.has(card.user.id) ? [{ card, games, kinds }] : [];
    }),
  };
}

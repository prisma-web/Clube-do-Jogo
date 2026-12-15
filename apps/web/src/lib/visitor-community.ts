import { unstable_cache } from "next/cache";
import { readCommunityHome, searchLists, searchPeople } from "@clube-do-jogo/data";
import type { CommunityHome, CommunityList, CommunityPerson, ExplorePage } from "@clube-do-jogo/domain";
import { matchesSearch, searchKey } from "@clube-do-jogo/domain/search";
import { createVisitorClient } from "./supabase/server";

const REFRESH_SECONDS = 60 * 60;
const PAGE_SIZE = 40;
const MOST_PAGES = 5;
const ATTEMPTS = 2;

interface VisitorCommunity {
  home: CommunityHome;
  lists: CommunityList[];
  people: CommunityPerson[];
}

async function firstPages<T>(read: (page: { offset: number; limit: number }) => Promise<ExplorePage<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const found = await read({ offset: page * PAGE_SIZE, limit: PAGE_SIZE });
    items.push(...found.items);
    if (!found.hasMore) break;
  }
  return items;
}

async function readCommunity(): Promise<VisitorCommunity | null> {
  const db = createVisitorClient();
  for (let attempt = 1; ; attempt += 1)
    try {
      const [home, lists, people] = await Promise.all([
        readCommunityHome(db),
        firstPages((page) => searchLists(db, page)),
        firstPages((page) => searchPeople(db, page)),
      ]);
      return { home, lists, people };
    } catch (error) {
      if (attempt < ATTEMPTS) continue;
      console.error("Catálogo sem conta sem a comunidade até a próxima hora:", error);
      return null;
    }
}

let held: { period: number; community: Promise<VisitorCommunity | null> } | null = null;

function visitorCommunity() {
  const period = Math.floor(Date.now() / 1000 / REFRESH_SECONDS);
  if (held?.period !== period)
    held = { period, community: unstable_cache(readCommunity, ["visitor-community", String(period)], { revalidate: REFRESH_SECONDS })() };
  return held.community;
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

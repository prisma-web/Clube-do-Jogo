import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import type { DataClient } from '@clube-do-jogo/data';
import { ACTIVE_PEOPLE, PEOPLE_SUGGESTIONS, type AnnouncedGame, type CatalogDiscoverSource, type CommunityList, type CommunityPerson, type ExplorePage, type ExploreSearch, type Game, type GameReview } from '@clube-do-jogo/domain';
import { gameGenreFilter, similarGames } from '@clube-do-jogo/domain/catalog-taxonomy';
import { keys } from './keys';
import { useClientSession, type ClientSession } from './session';

export const CATALOG_PAGE_SIZE = 24;
export const SEARCH_ALL_GAMES = 4;
export const SEARCH_ALL_OTHERS = 4;

export interface CatalogFilters {
  search: string;
  source: CatalogDiscoverSource;
  genre: string;
  platform: string;
  year: string;
}

const numberOrUndefined = (value: string) => (value ? Number(value) : undefined);

export async function readCatalogPage(dataClient: DataClient, session: Pick<ClientSession, 'userId' | 'isDemo'>, filters: CatalogFilters, offset = 0, limit = CATALOG_PAGE_SIZE): Promise<ExplorePage<Game>> {
  const page = await dataClient.readDiscoveryPage({
    userId: session.userId ?? '',
    isDemo: session.isDemo,
    source: filters.source,
    filters: { search: filters.search || undefined, genre: numberOrUndefined(filters.genre), platform: numberOrUndefined(filters.platform), year: numberOrUndefined(filters.year) },
    offset,
    limit,
  });
  return { items: page.items.map(({ game }) => game), hasMore: page.hasMore };
}

export async function readAnnouncedPage(dataClient: DataClient, session: Pick<ClientSession, 'userId' | 'isDemo'>, offset = 0, limit = CATALOG_PAGE_SIZE): Promise<ExplorePage<AnnouncedGame>> {
  const page = await dataClient.readDiscoveryPage({ userId: session.userId ?? '', isDemo: session.isDemo, source: 'announced', filters: {}, offset, limit });
  return {
    items: page.items.flatMap(({ game, announcement }) => (announcement ? [{ game, announcement }] : [])),
    hasMore: page.hasMore,
  };
}

const pagedCache = new WeakMap<InfiniteData<ExplorePage<{ id: string }>>, unknown[]>();

export function pagedItems<T extends { id: string }>(data: InfiniteData<ExplorePage<T>> | undefined): T[] | undefined {
  if (!data) return undefined;
  const known = pagedCache.get(data);
  if (known) return known as T[];
  const seen = new Set<string>();
  const items: T[] = [];
  for (const page of data.pages)
    for (const item of page.items)
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
  pagedCache.set(data, items);
  return items;
}

export type WithItems<R, T> = R & { readonly items: T[] | undefined };

function withItems<R extends object, T>(result: R, items: T[] | undefined): WithItems<R, T> {
  return new Proxy(result, { get: (target, key, receiver) => (key === 'items' ? items : Reflect.get(target, key, receiver)) }) as WithItems<R, T>;
}

function usePaged<T extends { id: string }>(queryKey: readonly unknown[], enabled: boolean, read: (offset: number) => Promise<ExplorePage<T>>) {
  const query = useInfiniteQuery<ExplorePage<T>, Error, InfiniteData<ExplorePage<T>>, readonly unknown[], number>({
    queryKey,
    enabled,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => read(pageParam),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.reduce((sum, page) => sum + page.items.length, 0) : undefined),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  return withItems(query, pagedItems(query.data));
}

export function useCatalogGames(filters: CatalogFilters) {
  const session = useClientSession();
  return usePaged<Game>([...keys.catalog(session), filters], session.ready, (offset) => readCatalogPage(session.dataClient, session, filters, offset));
}

export function useAnnouncedGames() {
  const session = useClientSession();
  return usePaged<AnnouncedGame & { id: string }>([...keys.catalog(session), 'announced'], session.ready, async (offset) => {
    const page = await readAnnouncedPage(session.dataClient, session, offset);
    return { items: page.items.map((item) => ({ ...item, id: item.game.id })), hasMore: page.hasMore };
  });
}

export function useHasRatedGames() {
  const session = useClientSession();
  return useQuery<boolean, Error>({
    queryKey: [...keys.catalog(session), 'has-rated'],
    enabled: session.ready,
    staleTime: 3_600_000,
    queryFn: async () => {
      if (session.isDemo) return true;
      const page = await readCatalogPage(session.dataClient, session, { search: '', source: 'rated', genre: '', platform: '', year: '' }, 0, 3);
      return page.items.some((game) => game.average_rating != null);
    },
  }).data;
}

const nothing = <T>(): ExplorePage<T> => ({ items: [], hasMore: false });

type Reader = Pick<ClientSession, 'userId' | 'isDemo'>;

export interface ListFilters {
  search: string;
  genre: string;
  year: string;
  sort: 'recent' | 'size';
}

export async function readListsPage(dataClient: DataClient, session: Reader, filters: Partial<ListFilters>, offset = 0, limit?: number): Promise<ExplorePage<CommunityList>> {
  if (session.isDemo) return nothing();
  const year = numberOrUndefined(filters.year ?? '');
  const query = { genre: numberOrUndefined(filters.genre ?? ''), sort: filters.sort, offset, limit };
  if (!session.userId) return dataClient.explore.searchPublicLists({ ...query, q: filters.search || undefined, year });
  return dataClient.explore.searchLists({ ...query, search: filters.search, yearFrom: year, yearTo: year });
}

export async function readPeoplePage(dataClient: DataClient, session: Reader, search: string, offset = 0, limit?: number): Promise<ExplorePage<CommunityPerson>> {
  if (session.isDemo) return nothing();
  if (!session.userId) return dataClient.explore.searchPublicPeople({ q: search || undefined, offset, limit });
  return dataClient.explore.searchPeople({ search: search || undefined, sort: search ? undefined : 'suggested', offset, limit });
}

export async function readSearchAll(dataClient: DataClient, session: Pick<ClientSession, 'userId' | 'isDemo'>, search: string): Promise<ExploreSearch> {
  if (!session.isDemo && search.trim().length > 1) return dataClient.explore.searchAll(search);
  const [games, lists, people] = await Promise.all([
    readCatalogPage(dataClient, session, { search, source: 'recent', genre: '', platform: '', year: '' }, 0, SEARCH_ALL_GAMES),
    readListsPage(dataClient, session, { search }, 0, SEARCH_ALL_OTHERS).catch(() => nothing<CommunityList>()),
    search || session.userId ? readPeoplePage(dataClient, session, search, 0, SEARCH_ALL_OTHERS).catch(() => nothing<CommunityPerson>()) : nothing<CommunityPerson>(),
  ]);
  return { games, lists, people };
}

export function useSearchAll(search: string, enabled = true) {
  const session = useClientSession();
  return useQuery<ExploreSearch, Error>({
    queryKey: [...keys.catalog(session), 'all', search],
    enabled: enabled && session.ready,
    queryFn: () => readSearchAll(session.dataClient, session, search),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
}

export function useCommunityLists(filters: ListFilters) {
  const session = useClientSession();
  return usePaged<CommunityList>([...keys.catalog(session), 'lists', filters], session.ready, (offset) => readListsPage(session.dataClient, session, filters, offset));
}

export function useGameReviews(gameId: string, enabled = true) {
  const session = useClientSession();
  return usePaged<GameReview>(keys.gameReviews(session, gameId), enabled && session.ready && !session.isDemo && !!gameId, (offset) => session.dataClient.explore.readGameReviews(gameId, offset));
}

export function useGameLists(gameId: string, enabled = true) {
  const session = useClientSession();
  return usePaged<CommunityList>(keys.gameLists(session, gameId), enabled && session.ready && !session.isDemo && !!gameId, (offset) => session.dataClient.explore.readGameLists(gameId, offset));
}

const SIMILAR_CANDIDATES = 40;
export const SIMILAR_GAMES = 9;

export function useSimilarGames(game: Pick<Game, 'id' | 'genres'>, enabled = true) {
  const session = useClientSession();
  const genre = gameGenreFilter(game.genres);
  const query = useQuery<Game[], Error>({
    queryKey: keys.similarGames(session, game.id, genre),
    enabled: enabled && session.ready && !!genre,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const page = await readCatalogPage(session.dataClient, session, { search: '', source: 'rated', genre, platform: '', year: '' }, 0, SIMILAR_CANDIDATES);
      return similarGames(game, page.items, SIMILAR_GAMES);
    },
  });
  return { ...query, genre };
}

export function usePeopleSearch(search: string) {
  const session = useClientSession();
  return usePaged<CommunityPerson>([...keys.catalog(session), 'people', search], session.ready && !!search, (offset) => readPeoplePage(session.dataClient, session, search, offset));
}

export function useSuggestedPeople() {
  const session = useClientSession();
  const { limit, title } = session.userId ? PEOPLE_SUGGESTIONS : ACTIVE_PEOPLE;
  const query = useQuery<CommunityPerson[], Error>({
    queryKey: [...keys.catalog(session), 'suggested-people'],
    enabled: session.ready,
    queryFn: async () => (await readPeoplePage(session.dataClient, session, '', 0, limit)).items,
    staleTime: 5 * 60_000,
  });
  return { ...query, title };
}

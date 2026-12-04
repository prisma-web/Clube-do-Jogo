import { useCallback } from 'react';
import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import { isSearchableQuery, type ListSearch, type PeopleSearch } from '@clube-do-jogo/data';
import { isFollowActive, PEOPLE_SUGGESTIONS, personFollowState, toggledFollowState, withFollowState, type CommunityList, type CommunityPerson, type ExplorePage, type ExploreSearch } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';
import { useFollow } from './follow-queries';

const PAGE_SIZE = 24;
const OVERVIEW_GAMES = 6;
const OVERVIEW_OTHERS = 4;

type Context = ReturnType<typeof useAppInternal>;
type PeoplePages = InfiniteData<ExplorePage<CommunityPerson>, number>;

function searchKey(context: Context, ...parts: unknown[]) {
  return ['diary', context.sessionEpoch, context.userId, 'search', ...parts] as const;
}

function suggestionsKey(context: Context) {
  return ['people-suggestions', context.sessionEpoch, context.userId] as const;
}

function nextOffset<T>(last: ExplorePage<T>, pages: ReadonlyArray<ExplorePage<T>>) {
  return last.hasMore ? pages.length * PAGE_SIZE : undefined;
}

function uniqueItems<T extends { id: string }>(data: InfiniteData<ExplorePage<T>, number>): T[] {
  return [...new Map(data.pages.flatMap(page => page.items).map(item => [item.id, item])).values()];
}

export function useListSearch(query: Omit<ListSearch, 'offset' | 'limit'>, enabled = true) {
  const context = useAppInternal();
  return useInfiniteQuery<ExplorePage<CommunityList>, Error, CommunityList[], readonly unknown[], number>({
    queryKey: searchKey(context, 'lists', query),
    enabled: enabled && context.ready && Boolean(context.userId) && !context.isDemo,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => context.dataClient.explore.searchLists({ ...query, offset: pageParam, limit: PAGE_SIZE }),
    getNextPageParam: nextOffset,
    select: uniqueItems,
  });
}

export function usePeopleSearch(query: Omit<PeopleSearch, 'offset' | 'limit'>, enabled = true) {
  const context = useAppInternal();
  return useInfiniteQuery<ExplorePage<CommunityPerson>, Error, CommunityPerson[], readonly unknown[], number>({
    queryKey: searchKey(context, 'people', query),
    enabled: enabled && context.ready && Boolean(context.userId) && !context.isDemo,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => context.dataClient.explore.searchPeople({ ...query, offset: pageParam, limit: PAGE_SIZE }),
    getNextPageParam: nextOffset,
    select: uniqueItems,
  });
}

export function useSuggestedPeople() {
  const context = useAppInternal();
  return useInfiniteQuery<ExplorePage<CommunityPerson>, Error, CommunityPerson[], readonly unknown[], number>({
    queryKey: suggestionsKey(context),
    enabled: context.ready && Boolean(context.userId) && !context.isDemo,
    initialPageParam: 0,
    queryFn: () => context.dataClient.explore.searchPeople({ sort: 'suggested', limit: PEOPLE_SUGGESTIONS.limit }),
    getNextPageParam: () => undefined,
    select: uniqueItems,
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useSearchOverview(search: string) {
  const context = useAppInternal();
  return useQuery<ExploreSearch, Error>({
    queryKey: searchKey(context, 'overview', search),
    enabled: context.ready && Boolean(context.userId),
    queryFn: async () => {
      const { dataClient, isDemo, userId } = context;
      if (!isDemo && isSearchableQuery(search)) return dataClient.explore.searchAll(search);
      const others = { search: search || undefined, limit: OVERVIEW_OTHERS };
      const [games, lists, people] = await Promise.all([
        dataClient.readDiscoveryPage({ userId: userId!, isDemo, source: 'recent', filters: { search: search || undefined }, offset: 0, limit: OVERVIEW_GAMES }),
        isDemo ? { items: [], hasMore: false } : dataClient.explore.searchLists(others),
        isDemo ? { items: [], hasMore: false } : dataClient.explore.searchPeople({ ...others, sort: search ? undefined : 'suggested' }),
      ]);
      return { games: { items: games.items.map(({ game }) => game), hasMore: games.hasMore }, lists, people };
    },
  });
}

export function useFollowPerson(person: CommunityPerson) {
  const context = useAppInternal();
  const follow = useFollow();
  const { mutate } = follow;
  const saved = personFollowState(person);
  const state = follow.isPending ? toggledFollowState(saved, person.profile_locked === true) : saved;
  const { queryClient } = context;
  const toggle = useCallback(() => {
    mutate({ userId: person.id, follow: !isFollowActive(personFollowState(person)) }, {
      onSuccess: next => {
        const patch = (item: CommunityPerson) => (item.id === person.id ? withFollowState(item, next) : item);
        for (const queryKey of [searchKey(context, 'people'), suggestionsKey(context)])
          queryClient.setQueriesData<PeoplePages>({ queryKey }, data => data && {
            ...data,
            pages: data.pages.map(page => ({ ...page, items: page.items.map(patch) })),
          });
        queryClient.setQueriesData<ExploreSearch>({ queryKey: searchKey(context, 'overview') }, data => data && {
          ...data,
          people: { ...data.people, items: data.people.items.map(patch) },
        });
      },
    });
  }, [context, mutate, person, queryClient]);
  return { state, toggle, pending: follow.isPending, failed: follow.isError };
}

import {
  TRENDING,
  visitorLabels,
  type ClubInvitePreview,
  type CommunityHome,
  type CommunityList,
  type CommunityPerson,
  type ExploreFriends,
  type ExploreHome,
  type ExplorePage,
  type ExploreSearch,
  type GameReview,
  type ListSortOrder,
  type StaffPost,
  type TrendingEntry,
  type TrendingSignal,
} from '@clube-do-jogo/domain';
import { genreFilters, platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';
import { ApiError, readApiJson, type ApiTransport } from './api';
import { apiRoutes, GAME_COMMUNITY_PAGE_SIZE, type ExploreListsRequestQuery, type ExplorePeopleRequestQuery } from './api-contracts';
import type { DiaryPage, FollowDirection, FollowPeople, ListDetail } from './diary';
import type { PublicProfilePage } from './visitor-profile';
import { DataError, withDataErrors } from './errors';
import type { Json } from './supabase';
import type { DatabasePort } from './port';

export type ListSort = ListSortOrder;
export type PeopleSort = 'active' | 'name' | 'suggested';

export interface ListSearch {
  search?: string;
  genre?: number;
  platform?: number;
  yearFrom?: number;
  yearTo?: number;
  sort?: ListSort;
  offset?: number;
  limit?: number;
}

export interface PeopleSearch {
  search?: string;
  sort?: PeopleSort;
  offset?: number;
  limit?: number;
}

const answer = <T>({ data, error }: { data: Json | null; error: unknown }): T => {
  if (error) throw error;
  return data as unknown as T;
};

const page = <T>({ items, has_more }: { items: T[]; has_more: boolean }): ExplorePage<T> => ({ items, hasMore: has_more });

export async function searchLists(supabase: DatabasePort, query: ListSearch = {}): Promise<ExplorePage<CommunityList>> {
  return page(answer(await supabase.rpc('search_lists', {
    search: query.search,
    genre_patterns: query.genre === undefined ? undefined : genreFilters[query.genre]?.map(name => `%${name}%`) ?? [],
    platform_patterns: query.platform === undefined ? undefined : platformCatalog.find(({ id }) => id === query.platform)?.aliases ?? [],
    year_from: query.yearFrom,
    year_to: query.yearTo,
    sort: query.sort,
    page_offset: query.offset,
    page_size: query.limit,
  })));
}

export async function searchPeople(supabase: DatabasePort, query: PeopleSearch = {}): Promise<ExplorePage<CommunityPerson>> {
  return page(answer(await supabase.rpc('search_people', {
    search: query.search,
    sort: query.sort,
    page_offset: query.offset,
    page_size: query.limit,
  })));
}

const gamePage = (gameId: string, offset: number, size = GAME_COMMUNITY_PAGE_SIZE) => ({ target_game: gameId, page_offset: offset, page_size: size });

export async function readGameReviews(supabase: DatabasePort, gameId: string, offset: number, size?: number): Promise<ExplorePage<GameReview>> {
  return page(answer(await supabase.rpc('public_game_reviews', gamePage(gameId, offset, size))));
}

export async function readGameLists(supabase: DatabasePort, gameId: string, offset: number, size?: number): Promise<ExplorePage<CommunityList>> {
  return page(answer(await supabase.rpc('public_game_lists', gamePage(gameId, offset, size))));
}

export async function readCommunityHome(supabase: DatabasePort): Promise<CommunityHome> {
  return answer(await supabase.rpc('explore_home'));
}

export async function readTrendingSignals(supabase: DatabasePort): Promise<TrendingSignal[]> {
  const rows = answer<Array<{ game_id: string; score: number | string; people: number }>>(await supabase.rpc('trending_signals', {
    window_days: TRENDING.windowDays,
    half_life_days: TRENDING.halfLifeDays,
    min_people: TRENDING.minPeople,
    min_account_days: TRENDING.minAccountDays,
  }));
  return rows.map(({ game_id, score, people }) => ({ game_id, score: Number(score), people }));
}

export async function saveTrendingGames(supabase: DatabasePort, entries: readonly TrendingEntry[]): Promise<number> {
  return answer<number>(await supabase.rpc('save_trending_games', { entries: entries as unknown as Json }));
}

export class ExploreDataClient {
  private readonly supabase: DatabasePort | null;
  private readonly api: ApiTransport | null;

  constructor(supabase: DatabasePort | null, api: ApiTransport | null) {
    this.supabase = supabase;
    this.api = api;
  }

  private read<T>(operation: string, message: string, task: (supabase: DatabasePort) => Promise<T>): Promise<T> {
    return withDataErrors(operation, message, async () => {
      if (!this.supabase) throw new DataError(operation, 'Configure o Supabase para explorar a comunidade.');
      return task(this.supabase);
    });
  }

  private request<T>(operation: string, message: string, path: string): Promise<T> {
    return withDataErrors(operation, message, async () => {
      if (!this.api) throw new DataError(operation, 'Configure a URL da API para explorar jogos.');
      return readApiJson<T>(this.api, path);
    });
  }

  async readHome(): Promise<ExploreHome> {
    const home = await this.request<ExploreHome>('ler início público', 'Não foi possível carregar o Início.', apiRoutes.exploreHome.path);
    return { ...home, announced: Array.isArray(home.announced) ? home.announced : [] };
  }

  searchAll(query: string): Promise<ExploreSearch> {
    return this.request('buscar em tudo', 'Não foi possível buscar agora.', apiRoutes.searchAll.path({ q: query }));
  }

  readGameReviews(gameId: string, offset = 0): Promise<ExplorePage<GameReview>> {
    return this.request('ler análises do jogo', 'Não foi possível carregar as análises.', apiRoutes.gameReviews.path(gameId, { offset: String(offset) }));
  }

  readGameLists(gameId: string, offset = 0): Promise<ExplorePage<CommunityList>> {
    return this.request('ler listas com o jogo', 'Não foi possível carregar as listas.', apiRoutes.gameLists.path(gameId, { offset: String(offset) }));
  }

  readFriends(): Promise<ExploreFriends> {
    return this.read('ler amigos', 'Não foi possível carregar o que seus amigos jogam.', async supabase => answer(await supabase.rpc('explore_friends')));
  }

  searchLists(query: ListSearch = {}): Promise<ExplorePage<CommunityList>> {
    return this.read('buscar listas', 'Não foi possível carregar as listas.', supabase => searchLists(supabase, query));
  }

  searchPeople(query: PeopleSearch = {}): Promise<ExplorePage<CommunityPerson>> {
    return this.read('buscar pessoas', 'Não foi possível carregar as pessoas.', supabase => searchPeople(supabase, query));
  }

  searchPublicLists(query: ExploreListsRequestQuery = {}): Promise<ExplorePage<CommunityList>> {
    return this.request('buscar listas públicas', 'Não foi possível carregar as listas.', apiRoutes.exploreLists.path(query));
  }

  searchPublicPeople(query: ExplorePeopleRequestQuery = {}): Promise<ExplorePage<CommunityPerson>> {
    return this.request('buscar pessoas sem conta', 'Não foi possível carregar as pessoas.', apiRoutes.explorePeople.path(query));
  }

  readPublicList(listId: string): Promise<ListDetail | null> {
    return this.publicPage('abrir lista pública', apiRoutes.publicList.path(listId));
  }

  readPublicProfile(profileId: string): Promise<PublicProfilePage | null> {
    return this.publicPage('abrir perfil público', apiRoutes.publicProfile.path(profileId));
  }

  readPublicDiary(profileId: string, offset: number): Promise<DiaryPage | null> {
    return this.publicPage('ler diário público', apiRoutes.publicProfileDiary.path(profileId, { offset: String(offset) }));
  }

  readPublicPeople(profileId: string, direction: FollowDirection): Promise<FollowPeople | null> {
    return this.publicPage('ler seguidores públicos', apiRoutes.publicProfilePeople.path(profileId, { direction }));
  }

  readPublicInvite(token: string): Promise<ClubInvitePreview | null> {
    return this.publicPage('abrir convite', apiRoutes.invitePreview.path(token));
  }

  private publicPage<T>(operation: string, path: string): Promise<T | null> {
    return this.request<T>(operation, visitorLabels.failed, path).catch((error: unknown) => {
      if (!(error instanceof DataError) || !(error.cause instanceof ApiError)) throw error;
      const { code, message } = error.cause;
      if (code === '404') return null;
      throw code === '410' || code === '429' ? new DataError(operation, message, error.cause, code) : error;
    });
  }

  readStaffPost(postId: string): Promise<StaffPost | null> {
    return this.read('ler novidade da equipe', 'Não foi possível carregar o texto.', async supabase => {
      const { data, error } = await supabase.from('staff_posts').select('*').eq('id', postId).maybeSingle();
      if (error) throw error;
      return data;
    });
  }
}

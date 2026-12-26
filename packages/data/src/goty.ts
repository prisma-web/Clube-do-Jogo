import { ApiError, readApiJson, type ApiTransport } from './api';
import { apiRoutes, type GotyResolveCoversResponse, type GotySearchGamesResponse } from './api-contracts';
import { createSupabaseDataPort, type DatabasePort, type DataPort } from './port';
import { rpcArgsAcceptingNull, type DataSupabaseClient } from './supabase';
import {
  gotyCopy,
  UserFacingError,
  GOTY_2026_DEFAULT_EVENT,
  GOTY_2026_EDITION_YEAR,
  GOTY_2026_PERSONAL_CATEGORIES,
  GOTY_MAIN_CATEGORY,
  isBolaoVotingOpen,
  resolveCoversInBatches,
  type GotyBolaoSubmission,
  type GotyBolaoVote,
  type GotyCategory,
  type GotyEventConfig,
  type GotyEventStatus,
  type GotyFullState,
  type GotyNominee,
  type GotyPersonAnswers,
  type GotyPersonalCategory,
  type GotyPersonalPick,
  type GotyResults,
  type GotySearchGameResult,
  type Profile,
} from '@clube-do-jogo/domain';
import { createDemoGotyState, searchGotyCuratedCatalog } from '@clube-do-jogo/domain/demo';
import type { DemoStore } from './demo';
import { DataError, toDataError, withDataErrors } from './errors';

const DEMO_STORAGE_KEY = 'clube-do-jogo:goty-2026:demo-state:v2';

export interface GotyCardData {
  answered: number;
  nominees: Pick<GotyNominee, 'id' | 'title' | 'image_url' | 'nominee_kind' | 'game_id'>[];
}

export interface GotyScope {
  userId: string;
  isDemo: boolean;
  editionYear?: number;
}

export interface SaveBolaoVoteInput extends GotyScope {
  categoryId: string;
  nomineeId: string;
}

export interface ConfirmBolaoInput extends GotyScope {
  confirm: boolean;
}

export interface SavePersonalPickInput extends GotyScope {
  categoryId: string;
  game: GotySearchGameResult;
}

export interface ClearPersonalPickInput extends GotyScope {
  categoryId: string;
}

export interface AdminUpdateEventInput extends GotyScope {
  status?: GotyEventStatus;
  votingClosesAt?: string | null;
  personalVotingOpen?: boolean;
}

export interface AdminSetWinnerInput extends GotyScope {
  categoryId: string;
  winnerNomineeId: string | null;
}

export interface GotyDemoStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

let configuredDemoStorage: GotyDemoStorage | null | undefined;

export function configureGotyDemoStorage(storage: GotyDemoStorage | null | undefined): void {
  configuredDemoStorage = storage;
}

function detectDemoStorage(): GotyDemoStorage | null {
  try {
    const candidate = (globalThis as { localStorage?: unknown }).localStorage as Partial<GotyDemoStorage> | undefined;
    if (
      candidate
      && typeof candidate.getItem === 'function'
      && typeof candidate.setItem === 'function'
    ) {
      return candidate as GotyDemoStorage;
    }
  } catch {
  }
  return null;
}

function resolveDemoStorage(): GotyDemoStorage | null {
  return configuredDemoStorage === undefined ? detectDemoStorage() : configuredDemoStorage;
}

function readDemoStorage(): GotyFullState | null {
  const storage = resolveDemoStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GotyFullState;
    if (!parsed || !Array.isArray(parsed.categories) || parsed.categories.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeDemoStorage(state: GotyFullState): void {
  const storage = resolveDemoStorage();
  if (!storage) return;
  try {
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
  }
}

let inMemoryDemoState: GotyFullState | null = null;

function cloneState(state: GotyFullState): GotyFullState {
  return JSON.parse(JSON.stringify(state)) as GotyFullState;
}

function loadDemoState(): GotyFullState {
  const fromStorage = readDemoStorage();
  if (fromStorage) {
    inMemoryDemoState = fromStorage;
    return cloneState(fromStorage);
  }
  if (!inMemoryDemoState) {
    inMemoryDemoState = createDemoGotyState();
  }
  return cloneState(inMemoryDemoState);
}

function persistDemoState(next: GotyFullState): GotyFullState {
  inMemoryDemoState = cloneState(next);
  writeDemoStorage(inMemoryDemoState);
  return cloneState(inMemoryDemoState);
}

export function resetDemoGotyState(): void {
  inMemoryDemoState = createDemoGotyState();
  writeDemoStorage(inMemoryDemoState);
}

const PAGE_ROWS = 1000;

async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE_ROWS - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < PAGE_ROWS) return rows;
  }
}

const API_FALLBACK = 'A API não conseguiu concluir a solicitação.';

async function withApiErrors<T>(operation: string, message: string, task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (cause) {
    if (cause instanceof ApiError && cause.message !== API_FALLBACK) throw new DataError(operation, cause.message, cause, cause.code);
    throw toDataError(operation, message, cause);
  }
}

function responseError(response: { error: unknown }): void {
  if (response.error) throw response.error;
}

export class GotyDataClient {
  private readonly port: DataPort | null;
  private readonly demo: DemoStore | null;
  private readonly api: ApiTransport | null;

  constructor(supabase?: DataSupabaseClient | null, demo?: DemoStore | null, api?: ApiTransport | null, port?: DataPort | null) {
    this.port = port ?? (supabase ? createSupabaseDataPort(supabase) : null);
    this.demo = demo ?? null;
    this.api = api ?? null;
  }

  private transport(operation: string): ApiTransport {
    if (!this.api) throw new DataError(operation, 'Configure a URL da API para buscar jogos.');
    return this.api;
  }

  async searchGames(input: { query: string; includeAllYears: boolean; isDemo: boolean; limit?: number }): Promise<GotySearchGameResult[]> {
    const limit = input.limit ?? 18;
    if (input.isDemo) return searchGotyCuratedCatalog(input.query, limit);
    return withApiErrors('buscar jogos do GOTY', 'Não foi possível buscar jogos.', async () => {
      const path = apiRoutes.gotySearchGames.path({ q: input.query, includeAllYears: input.includeAllYears ? 'true' : 'false', limit: String(limit) });
      const payload = await readApiJson<GotySearchGamesResponse>(this.transport('buscar jogos do GOTY'), path, { method: apiRoutes.gotySearchGames.method });
      return payload?.items || [];
    });
  }

  async resolveCovers(editionYear: number): Promise<number> {
    return withApiErrors('buscar capas do GOTY', 'Não foi possível buscar as capas.', () =>
      resolveCoversInBatches({
        requestBatch: offset =>
          readApiJson<GotyResolveCoversResponse>(this.transport('buscar capas do GOTY'), apiRoutes.gotyResolveCovers.path, {
            method: apiRoutes.gotyResolveCovers.method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ limit: 20, offset, editionYear }),
          }),
      }),
    );
  }

  private client(operation: string): DatabasePort {
    if (!this.port) {
      throw new DataError(operation, 'Configure o Supabase para sincronizar o GOTY 2026.');
    }
    return this.port.database;
  }

  async readFullState(scope: GotyScope): Promise<GotyFullState> {
    const editionYear = scope.editionYear ?? GOTY_2026_EDITION_YEAR;
    if (scope.isDemo) {
      const state = loadDemoState();
      const demo = this.demo;
      return demo ? { ...state, profiles: state.profiles.map(profile => demo.readProfile(profile.id)) } : state;
    }

    return withDataErrors('carregar dados do GOTY 2026', 'Não foi possível carregar o evento GOTY 2026.', async () => {
      const client = this.client('carregar dados do GOTY 2026');
      const [
        eventRes,
        categoriesRes,
        nomineesRes,
        votes,
        submissions,
        personalCategoriesRes,
        personalPicks,
        clubmatesRes,
        followingRes,
        manageRes,
      ] = await Promise.all([
        client.from('goty_events').select('*').eq('edition_year', editionYear).maybeSingle(),
        client.from('goty_categories').select('*').eq('edition_year', editionYear).order('display_order', { ascending: true }),
        client.from('goty_nominees').select('*').eq('edition_year', editionYear).order('display_order', { ascending: true }),
        everyRow((from, to) => client.from('goty_bolao_votes').select('*').eq('edition_year', editionYear).order('id').range(from, to)),
        everyRow((from, to) => client.from('goty_bolao_submissions').select('*').eq('edition_year', editionYear).order('user_id').range(from, to)),
        client.from('goty_personal_categories').select('*').eq('edition_year', editionYear).order('display_order', { ascending: true }),
        everyRow((from, to) => client.from('goty_personal_picks').select('*').eq('edition_year', editionYear).order('id').range(from, to)),
        client.from('club_memberships').select('user_id').eq('status', 'active'),
        client.rpc('my_followee_ids'),
        client.rpc('goty_can_manage', { target_edition: editionYear }),
      ]);

      responseError(eventRes);
      responseError(categoriesRes);
      responseError(nomineesRes);
      responseError(personalCategoriesRes);
      responseError(clubmatesRes);
      responseError(followingRes);
      responseError(manageRes);

      const participantIds = Array.from(new Set([
        ...votes.map(vote => vote.user_id),
        ...submissions.map(item => item.user_id),
        ...personalPicks.map(pick => pick.user_id),
        scope.userId,
      ]));
      const profilesRes = await client
        .from('profiles')
        .select('id, name, avatar_url, avatar_crop')
        .in('id', participantIds);
      responseError(profilesRes);

      const event: GotyEventConfig = (eventRes.data as GotyEventConfig | null) || { ...GOTY_2026_DEFAULT_EVENT };
      const rawCategories = (categoriesRes.data || []) as Omit<GotyCategory, 'nominees'>[];
      const rawNominees = (nomineesRes.data || []) as GotyNominee[];

      const nomineesByCategory = new Map<string, GotyNominee[]>();
      for (const nominee of rawNominees) {
        const list = nomineesByCategory.get(nominee.category_id) || [];
        list.push(nominee);
        nomineesByCategory.set(nominee.category_id, list);
      }

      const categories: GotyCategory[] = rawCategories.length > 0
        ? rawCategories.map(category => ({
            ...category,
            nominees: (nomineesByCategory.get(category.id) || []).sort((a, b) => a.display_order - b.display_order),
          }))
        : (await import('@clube-do-jogo/domain/goty-categories-2026')).GOTY_2026_OFFICIAL_CATEGORIES;

      const personalCategories: GotyPersonalCategory[] = (personalCategoriesRes.data && personalCategoriesRes.data.length > 0)
        ? (personalCategoriesRes.data as GotyPersonalCategory[])
        : GOTY_2026_PERSONAL_CATEGORIES;

      return {
        event,
        categories,
        bolaoVotes: votes,
        bolaoSubmissions: submissions,
        personalCategories,
        personalPicks: personalPicks as GotyPersonalPick[],
        profiles: (profilesRes.data || []) as Profile[],
        circle: {
          clubs: Array.from(new Set((clubmatesRes.data || []).map(member => member.user_id))).filter(id => id !== scope.userId),
          following: followingRes.data || [],
        },
        canManage: manageRes.data === true,
      };
    });
  }

  async readEdition(editionYear: number = GOTY_2026_EDITION_YEAR): Promise<GotyEventConfig> {
    return withDataErrors('carregar o GOTY', 'Não foi possível carregar o GOTY.', async () => {
      const { data, error } = await this.client('carregar o GOTY')
        .from('goty_events')
        .select('*')
        .eq('edition_year', editionYear)
        .maybeSingle();
      if (error) throw error;
      return (data as GotyEventConfig | null) ?? { ...GOTY_2026_DEFAULT_EVENT };
    });
  }

  async readResults(editionYear: number): Promise<GotyResults> {
    return withDataErrors('carregar os vencedores do GOTY', 'Não foi possível carregar o GOTY.', async () => {
      const client = this.client('carregar os vencedores do GOTY');
      const [event, categories] = await Promise.all([
        this.readEdition(editionYear),
        client.from('goty_categories').select('*').eq('edition_year', editionYear),
      ]);
      if (categories.error) throw categories.error;
      return { event, categories: (categories.data ?? []) as GotyResults['categories'] };
    });
  }

  async readCard(scope: GotyScope & { editionYear: number }): Promise<GotyCardData> {
    if (scope.isDemo) {
      const state = await this.readFullState(scope);
      const main = state.categories.find(category => category.slug === GOTY_MAIN_CATEGORY);
      return { answered: state.bolaoVotes.filter(vote => vote.user_id === scope.userId).length, nominees: main?.nominees ?? [] };
    }
    return withDataErrors('carregar o cartão do GOTY', 'Não foi possível carregar o GOTY.', async () => {
      const client = this.client('carregar o cartão do GOTY');
      const [votes, nominees] = await Promise.all([
        client.from('goty_bolao_votes').select('category_id', { count: 'exact', head: true }).eq('edition_year', scope.editionYear).eq('user_id', scope.userId),
        client
          .from('goty_nominees')
          .select('id, title, image_url, nominee_kind, game_id, display_order')
          .eq('category_id', `tga${scope.editionYear}:${GOTY_MAIN_CATEGORY}`)
          .order('display_order'),
      ]);
      if (votes.error) throw votes.error;
      return { answered: votes.count ?? 0, nominees: (nominees.data as GotyCardData['nominees'] | null) ?? [] };
    });
  }

  async readPerson(personId: string, scope: Pick<GotyScope, 'isDemo' | 'editionYear'>): Promise<GotyPersonAnswers | null> {
    if (scope.isDemo) return null;
    return withDataErrors('carregar o GOTY da pessoa', 'Não foi possível carregar o GOTY desta pessoa.', async () => {
      const { data, error } = await this.client('carregar o GOTY da pessoa').rpc('profile_goty', {
        target_user: personId,
        target_edition: scope.editionYear ?? GOTY_2026_EDITION_YEAR,
      });
      if (error) throw error;
      return data as GotyPersonAnswers | null;
    });
  }

  watchEdition(editionYear: number, onChange: () => void): () => void {
    const realtime = this.port?.realtime;
    if (!realtime) return () => undefined;
    const filter = `edition_year=eq.${editionYear}`;
    return realtime.watch([
      { event: 'UPDATE', table: 'goty_events', filter },
      { event: 'UPDATE', table: 'goty_categories', filter },
    ], { onChange });
  }

  async saveBolaoVote(input: SaveBolaoVoteInput): Promise<GotyBolaoVote> {
    const editionYear = input.editionYear ?? GOTY_2026_EDITION_YEAR;
    const now = new Date().toISOString();

    if (input.isDemo) {
      const state = loadDemoState();
      if (!isBolaoVotingOpen(state.event)) {
        throw new DataError('salvar palpite do Bolão', 'O Bolão GOTY 2026 está encerrado para novas alterações.');
      }
      const nextVote: GotyBolaoVote = {
        id: `demo-bolao:${input.userId}:${input.categoryId}`,
        edition_year: editionYear,
        user_id: input.userId,
        category_id: input.categoryId,
        nominee_id: input.nomineeId,
        updated_at: now,
      };
      const existingIndex = state.bolaoVotes.findIndex(
        vote => vote.user_id === input.userId && vote.category_id === input.categoryId,
      );
      if (existingIndex >= 0) state.bolaoVotes[existingIndex] = nextVote;
      else state.bolaoVotes.push(nextVote);
      persistDemoState(state);
      return nextVote;
    }

    return withDataErrors('salvar palpite do Bolão', 'Não foi possível salvar seu palpite no Bolão.', async () => {
      const client = this.client('salvar palpite do Bolão');
      const { data, error } = await client
        .from('goty_bolao_votes')
        .upsert(
          {
            edition_year: editionYear,
            user_id: input.userId,
            category_id: input.categoryId,
            nominee_id: input.nomineeId,
            updated_at: now,
          },
          { onConflict: 'edition_year,user_id,category_id' },
        )
        .select('*')
        .single();
      if (error) throw error;
      return data as GotyBolaoVote;
    });
  }

  async setBolaoConfirmation(input: ConfirmBolaoInput): Promise<GotyBolaoSubmission> {
    const editionYear = input.editionYear ?? GOTY_2026_EDITION_YEAR;
    const now = new Date().toISOString();
    const confirmedAt = input.confirm ? now : null;

    if (input.isDemo) {
      const state = loadDemoState();
      if (!isBolaoVotingOpen(state.event)) {
        throw new DataError('confirmar Bolão', 'O Bolão GOTY 2026 já foi encerrado.');
      }
      const submission: GotyBolaoSubmission = {
        edition_year: editionYear,
        user_id: input.userId,
        confirmed_at: confirmedAt,
        updated_at: now,
      };
      const existingIndex = state.bolaoSubmissions.findIndex(item => item.user_id === input.userId);
      if (existingIndex >= 0) state.bolaoSubmissions[existingIndex] = submission;
      else state.bolaoSubmissions.push(submission);
      persistDemoState(state);
      return submission;
    }

    return withDataErrors('confirmar Bolão', 'Não foi possível registrar a confirmação do seu Bolão.', async () => {
      const client = this.client('confirmar Bolão');
      const { data, error } = await client
        .from('goty_bolao_submissions')
        .upsert(
          {
            edition_year: editionYear,
            user_id: input.userId,
            confirmed_at: confirmedAt,
            updated_at: now,
          },
          { onConflict: 'edition_year,user_id' },
        )
        .select('*')
        .single();
      if (error) throw error;
      return data as GotyBolaoSubmission;
    });
  }

  async savePersonalPick(input: SavePersonalPickInput): Promise<GotyPersonalPick> {
    const editionYear = input.editionYear ?? GOTY_2026_EDITION_YEAR;
    const now = new Date().toISOString();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.game.id);

    if (input.isDemo) {
      const state = loadDemoState();
      if (!state.event.personal_voting_open) {
        throw new DataError('salvar escolha no Seu GOTY', 'A edição do Seu GOTY 2026 está encerrada.');
      }
      const nextPick: GotyPersonalPick = {
        id: `demo-personal:${input.userId}:${input.categoryId}`,
        edition_year: editionYear,
        user_id: input.userId,
        category_id: input.categoryId,
        game_id: input.game.id,
        igdb_id: input.game.igdb_id ?? null,
        game_title: input.game.title,
        game_image_url: input.game.image_url,
        game_release_year: input.game.effective_release_year ?? input.game.release_year ?? 2026,
        game_platforms: input.game.platforms || [],
        game_genres: input.game.genres || [],
        release_eligibility: input.game.release_eligibility,
        updated_at: now,
      };
      const existingIndex = state.personalPicks.findIndex(
        pick => pick.user_id === input.userId && pick.category_id === input.categoryId,
      );
      if (existingIndex >= 0) state.personalPicks[existingIndex] = nextPick;
      else state.personalPicks.push(nextPick);
      persistDemoState(state);
      return nextPick;
    }

    return withDataErrors('salvar escolha no Seu GOTY', 'Não foi possível salvar sua escolha no Seu GOTY.', async () => {
      const client = this.client('salvar escolha no Seu GOTY');
      const { data, error } = await client
        .from('goty_personal_picks')
        .upsert(
          {
            edition_year: editionYear,
            user_id: input.userId,
            category_id: input.categoryId,
            game_id: isUuid ? input.game.id : null,
            igdb_id: input.game.igdb_id ?? null,
            game_title: input.game.title,
            game_image_url: input.game.image_url,
            game_release_year: input.game.effective_release_year ?? input.game.release_year ?? 2026,
            game_platforms: input.game.platforms || [],
            game_genres: input.game.genres || [],
            release_eligibility: input.game.release_eligibility,
            updated_at: now,
          },
          { onConflict: 'edition_year,user_id,category_id' },
        )
        .select('*')
        .single();
      if (error) throw error;
      return data as GotyPersonalPick;
    });
  }

  async clearPersonalPick(input: ClearPersonalPickInput): Promise<void> {
    const editionYear = input.editionYear ?? GOTY_2026_EDITION_YEAR;

    if (input.isDemo) {
      const state = loadDemoState();
      state.personalPicks = state.personalPicks.filter(
        pick => !(pick.user_id === input.userId && pick.category_id === input.categoryId),
      );
      persistDemoState(state);
      return;
    }

    const removed = await withDataErrors('remover escolha do Seu GOTY', 'Não foi possível remover sua escolha.', async () => {
      const client = this.client('remover escolha do Seu GOTY');
      const { data, error } = await client
        .from('goty_personal_picks')
        .delete()
        .eq('edition_year', editionYear)
        .eq('user_id', input.userId)
        .eq('category_id', input.categoryId)
        .select('category_id');
      if (error) throw error;
      return data?.length ?? 0;
    });
    if (!removed) throw new UserFacingError(gotyCopy.personalClosed);
  }

  async updateEventSettings(input: AdminUpdateEventInput): Promise<GotyEventConfig> {
    const editionYear = input.editionYear ?? GOTY_2026_EDITION_YEAR;

    if (input.isDemo) {
      const state = loadDemoState();
      state.event = {
        ...state.event,
        status: input.status ?? state.event.status,
        voting_closes_at: input.votingClosesAt !== undefined ? input.votingClosesAt : state.event.voting_closes_at,
        personal_voting_open: input.personalVotingOpen ?? state.event.personal_voting_open,
        updated_at: new Date().toISOString(),
      };
      persistDemoState(state);
      return state.event;
    }

    return withDataErrors('atualizar configurações do GOTY 2026', 'Não foi possível atualizar o estado do evento.', async () => {
      const client = this.client('atualizar configurações do GOTY 2026');
      const { data, error } = await client.rpc('set_goty_event_settings', rpcArgsAcceptingNull<
        'set_goty_event_settings',
        'next_status' | 'next_voting_closes_at' | 'next_personal_voting_open'
      >({
        target_edition_year: editionYear,
        next_status: input.status ?? null,
        next_voting_closes_at: input.votingClosesAt === undefined ? null : input.votingClosesAt,
        clear_voting_closes_at: input.votingClosesAt === null,
        next_personal_voting_open: input.personalVotingOpen ?? null,
      }));
      if (error) throw error;
      return data as GotyEventConfig;
    });
  }

  async setCategoryWinner(input: AdminSetWinnerInput): Promise<void> {
    const now = new Date().toISOString();

    if (input.isDemo) {
      const state = loadDemoState();
      state.categories = state.categories.map(category =>
        category.id === input.categoryId
          ? {
              ...category,
              winner_nominee_id: input.winnerNomineeId,
              winner_set_at: input.winnerNomineeId ? now : null,
              winner_set_by: input.winnerNomineeId ? input.userId : null,
            }
          : category,
      );
      persistDemoState(state);
      return;
    }

    return withDataErrors('registrar vencedor oficial', 'Não foi possível salvar o vencedor oficial da categoria.', async () => {
      const client = this.client('registrar vencedor oficial');
      const { error } = await client.rpc('set_goty_category_winner', rpcArgsAcceptingNull<
        'set_goty_category_winner',
        'target_winner_nominee_id'
      >({
        target_category_id: input.categoryId,
        target_winner_nominee_id: input.winnerNomineeId,
      }));
      if (error) throw error;
    });
  }
}

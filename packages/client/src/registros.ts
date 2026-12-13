import { useMemo, useSyncExternalStore } from 'react';
import { queryOptions, useQuery, useQueryClient, type InfiniteData, type QueryClient, type QueryKey } from '@tanstack/react-query';
import {
  fetchDiaryVisibility,
  fetchFollowedRegistros,
  fetchGameClubRelations,
  fetchRegistros,
  marksWithStatus,
  removeRegistro,
  saveRegistro,
  saveWant,
  shelfRatings,
  undoRegistro,
  type CycleState,
  type DiaryGame,
  type DiaryPage,
  type GameClubRelation,
  type FollowedRegistro,
  type GameMarksSnapshot,
  type RegistroResult,
  type ShelfEntry,
} from '@clube-do-jogo/data';
import {
  achievementCandidate,
  achievementLabels,
  achievementOf,
  applyChange,
  compareEntries,
  diaryErrorMessage,
  formChange,
  GAME_STATUS_LABELS,
  instantChange,
  latestRegistro,
  registroMessages,
  todayISO,
  type DiaryVisibility,
  type Game,
  type GameLog,
  type GameRegistros,
  type GameStatus,
  type InstantActionId,
  type RegistroForm,
} from '@clube-do-jogo/domain';
import { demoGame, demoRegistros, keepDemoRegistros } from './demo-diary';
import { keys } from './keys';
import { profileKeys } from './profile';
import { patchQuery, writeQuery } from './query-cache';
import { account, scopeOf, useClientSession, type ClientSession } from './session';

export type RegistroGameRef = string | DiaryGame;

const turns = new Map<string, number>();
const queue = new Map<string, Promise<unknown>>();
const saved = new Map<string, number>();
const savedListeners = new Set<() => void>();

const bump = (counter: Map<string, number>, gameId: string) => {
  const next = (counter.get(gameId) ?? 0) + 1;
  counter.set(gameId, next);
  return next;
};

const idOf = (game: RegistroGameRef) => (typeof game === 'string' ? game : game.id);

export function diaryGameOf(game: Pick<Game, 'id' | 'title' | 'image_url' | 'release_year' | 'platforms' | 'custom_club_id'>): DiaryGame {
  return { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null, custom_club_id: game.custom_club_id ?? null };
}

export function useSavedRegistros(gameId: string | null | undefined) {
  return useSyncExternalStore(
    (listener) => {
      savedListeners.add(listener);
      return () => void savedListeners.delete(listener);
    },
    () => (gameId && saved.get(gameId)) || 0,
    () => 0,
  );
}

export function shelfWith(entries: readonly ShelfEntry[], gameId: string, game: DiaryGame | null, { status, registros }: GameRegistros): ShelfEntry[] | null {
  const known = entries.find((entry) => entry.game.id === gameId);
  const rest = entries.filter((entry) => entry.game.id !== gameId);
  if (!status) return rest;
  const shown = known?.game ?? game;
  if (!shown) return null;
  const entry = { game: shown, status, ...shelfRatings(registros) };
  if (known?.status === status) return entries.map((item) => (item === known ? { ...entry, updated_at: known.updated_at } : item));
  return [{ ...entry, updated_at: new Date().toISOString() }, ...rest];
}

export function diaryWith(diary: InfiniteData<DiaryPage, unknown>, gameId: string, game: DiaryGame | null, registros: readonly GameLog[]): InfiniteData<DiaryPage, unknown> | null {
  const pages = diary.pages;
  const known = pages.flatMap((page) => page.entries).find((entry) => entry.game_id === gameId)?.game ?? game;
  if (!known && registros.length) return null;
  const kept = pages.map((page) => page.entries.filter((entry) => entry.game_id !== gameId));
  const last = pages.at(-1);
  const oldest = pages.flatMap((page) => page.entries).at(-1);
  const placed = kept.map((entries) => [...entries]);
  for (const registro of registros) {
    const entry = { ...registro, game: known! };
    if (last?.hasMore && oldest && compareEntries(entry, oldest) > 0) continue;
    const index = kept.findIndex((entries) => entries.length > 0 && compareEntries(entry, entries.at(-1)!) <= 0);
    placed[index < 0 ? Math.max(0, placed.length - 1) : index].push(entry);
  }
  return { ...diary, pages: pages.map((page, index) => ({ ...page, entries: (placed[index] ?? []).sort(compareEntries) })) };
}

function readRegistros(session: ClientSession, gameId: string): Promise<GameRegistros> {
  if (session.isDemo) return Promise.resolve(demoRegistros(gameId));
  return fetchRegistros(account(session), { userId: session.userId!, gameId });
}

export function useGameRegistros(gameId: string) {
  const session = useClientSession();
  return useQuery<GameRegistros, Error>({
    queryKey: keys.registros(session, gameId),
    enabled: session.ready && (!!session.userId || session.isDemo) && !!gameId,
    queryFn: () => readRegistros(session, gameId),
  });
}

export function useFollowedRegistros(gameId: string, enabled = true) {
  const session = useClientSession();
  return useQuery<FollowedRegistro[], Error>({
    queryKey: keys.followedRegistros(session, gameId),
    enabled: enabled && session.ready && (!!session.userId || session.isDemo) && !!gameId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchFollowedRegistros(account(session), gameId)),
  });
}

export function diaryVisibilityQuery(session: ClientSession) {
  return queryOptions<DiaryVisibility, Error>({
    queryKey: keys.visibility(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    staleTime: 300_000,
    queryFn: () => (session.isDemo ? Promise.resolve<DiaryVisibility>('public') : fetchDiaryVisibility(account(session), session.userId!)),
  });
}

export function useDiaryVisibility(enabled = true) {
  const options = diaryVisibilityQuery(useClientSession());
  return useQuery({ ...options, enabled: enabled && options.enabled });
}

export type Undo = () => Promise<void>;

export interface SaveOptions {
  onFail?: (message: string) => void;
  onSaved?: () => void;
  quiet?: boolean;
}

export function registroActions(session: ClientSession, queryClient: QueryClient) {
  const me = session.userId ?? '';
  const keyOf = (gameId: string) => keys.registros(session, gameId);
  const target = (gameId: string) => ({ userId: me, gameId });
  const read = (gameId: string) => readRegistros(session, gameId);
  const load = (gameId: string) => queryClient.fetchQuery({ queryKey: keyOf(gameId), queryFn: () => read(gameId), staleTime: 30_000 });
  const cached = (gameId: string) => queryClient.getQueryData<GameRegistros>(keyOf(gameId));
  const { show, dismiss } = session.notify;
  const logKeys = (): QueryKey[] => [keys.logs(session, me), profileKeys.logs(session, me, null)];

  function gameOf(game: RegistroGameRef): DiaryGame | null {
    if (typeof game !== 'string') return game;
    const shelved = queryClient.getQueryData<ShelfEntry[]>(keys.shelves(session))?.find((entry) => entry.game.id === game)?.game;
    if (shelved) return shelved;
    const known = queryClient.getQueryData<Game | null>(keys.game(session, game));
    return known ? diaryGameOf(known) : session.isDemo ? demoGame(game) : null;
  }

  function rewrite<T>(queryKey: QueryKey, update: (current: T) => T | null): boolean {
    const current = queryClient.getQueryData<T>(queryKey);
    if (current === undefined) {
      if (queryClient.getQueryState(queryKey)?.fetchStatus !== 'fetching') return true;
      void queryClient.cancelQueries({ queryKey, exact: true });
      return false;
    }
    const next = update(current);
    if (next === null) return false;
    writeQuery<T>(queryClient, queryKey, next);
    return true;
  }

  function place(ref: RegistroGameRef, next: GameRegistros): boolean {
    const gameId = idOf(ref);
    const game = gameOf(ref);
    const state: GameRegistros = { status: next.status, registros: next.registros };
    if (session.isDemo) keepDemoRegistros(gameId, game, state);
    writeQuery<GameRegistros>(queryClient, keyOf(gameId), state);
    patchQuery<GameMarksSnapshot>(queryClient, keys.marks(session), (marks) => marksWithStatus(marks, gameId, state.status));
    const shelved = rewrite<ShelfEntry[]>(keys.shelves(session), (entries) => shelfWith(entries, gameId, game, state));
    const logged = logKeys().map((queryKey) => rewrite<InfiniteData<DiaryPage, unknown>>(queryKey, (diary) => diaryWith(diary, gameId, game, state.registros)));
    return shelved && logged.every(Boolean);
  }

  function settle(gameId: string, placed: boolean) {
    bump(saved, gameId);
    savedListeners.forEach((listener) => listener());
    if (session.isDemo) return;
    const club = ['club', ...scopeOf(session)];
    void queryClient.invalidateQueries({ queryKey: club, predicate: ({ queryKey }) => queryKey[4] === 'class-progress' || queryKey[4] === 'badges' });
    for (const queryKey of [keys.exploreFriends(session), keys.stats(session, me), profileKeys.library(session, me)]) void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: keys.logs(session, me), predicate: ({ queryKey }) => queryKey.length > 5 && queryKey[5] !== 'live' });
    if (!placed) for (const queryKey of [keys.shelves(session), keys.logs(session, me)]) void queryClient.invalidateQueries({ queryKey, exact: true });
  }

  async function commit<T>(game: RegistroGameRef, before: GameRegistros, next: GameRegistros, send: () => Promise<T>, onSaved: (result: T) => GameRegistros) {
    const gameId = idOf(game);
    const turn = bump(turns, gameId);
    let placed = place(game, next);
    const sending = (queue.get(gameId) ?? Promise.resolve()).then(send);
    queue.set(
      gameId,
      sending.catch(() => undefined),
    );
    try {
      const result = await sending;
      if (turns.get(gameId) === turn) placed = place(game, onSaved(result));
      settle(gameId, placed);
      return result;
    } catch (error) {
      place(game, await read(gameId).catch(() => before));
      throw error;
    }
  }

  async function clubGame(gameId: string, ask: boolean): Promise<boolean> {
    const load = <T,>(queryKey: QueryKey, queryFn: () => Promise<T>) =>
      queryClient.getQueryData<T>(queryKey) ?? (ask ? queryClient.fetchQuery({ queryKey, queryFn }).catch(() => undefined) : undefined);
    const cycles = session.dataClient.clubId || session.isDemo ? await load<CycleState>(keys.cycles(session), () => session.dataClient.readCycles(session.isDemo)) : undefined;
    if (cycles?.cycles.some((cycle) => cycle.status === 'active' && cycle.game_id === gameId)) return true;
    if (session.isDemo) return false;
    const relations = await load<GameClubRelation[]>(keys.gameClubs(session, gameId), () => fetchGameClubRelations(account(session), gameId));
    return !!relations?.some((relation) => relation.kind === 'current');
  }

  function change(game: RegistroGameRef, before: GameRegistros, next: GameRegistros, send: () => Promise<RegistroResult>, message: string, { onFail, onSaved, quiet }: SaveOptions = {}, candidate: 'played' | 'finished' | null = null): Undo {
    const fail = (error: unknown) => show({ message: diaryErrorMessage(error), tone: 'error' });
    let failed = false;
    const sending = commit(game, before, next, session.isDemo ? () => Promise.resolve({ ...next, undo: null }) : send, (result) => result);
    sending.then(
      () => onSaved?.(),
      (error) => {
        failed = true;
        if (!onFail) return fail(error);
        dismiss();
        onFail(diaryErrorMessage(error));
      },
    );
    const undo = () =>
      commit(
        game,
        next,
        before,
        async () => {
          const done = await sending.catch(() => null);
          return done?.undo ? undoRegistro(account(session), done.undo) : session.isDemo ? before : read(idOf(game));
        },
        (result) => result,
      ).then(
        () => undefined,
        (error) => fail(error),
      );
    const announce = (achievement: ReturnType<typeof achievementOf>) => {
      if (failed) return;
      const shown = achievement ? gameOf(game) : null;
      show(achievement && shown ? { message: achievementLabels[achievement], undo: () => void undo(), achievement: { game: shown.title, image: shown.image_url } } : { message, undo: () => void undo() });
    };
    if (!quiet && candidate) void clubGame(idOf(game), candidate === 'finished').then((club) => announce(achievementOf(candidate, club)));
    else if (!quiet) announce(null);
    return undo;
  }

  function saveForm(game: RegistroGameRef, form: RegistroForm, before: GameRegistros, options?: SaveOptions): Undo {
    const gameId = idOf(game);
    const registro = formChange(form);
    const next = applyChange(before.registros, registro, { userId: me, gameId, visibility: form.visibility, now: new Date().toISOString() });
    return change(game, before, next, () => saveRegistro(account(session), target(gameId), registro, form.expectedStatus), registroMessages.saved, options, achievementCandidate(form));
  }

  async function act(game: RegistroGameRef, action: InstantActionId, options?: SaveOptions & { status?: 'paused' }): Promise<Undo> {
    const gameId = idOf(game);
    const before = await load(gameId);
    const latest = latestRegistro(before.registros);
    const registro = { ...instantChange(action, { latest, newId: session.newId(), today: todayISO() }), ...(options?.status && { status_after: options.status }) };
    const visibility = queryClient.getQueryData<DiaryVisibility>(keys.visibility(session)) ?? 'public';
    const next = applyChange(before.registros, registro, { userId: me, gameId, visibility, now: new Date().toISOString() });
    const expected = latest?.id === registro.id ? latest.status_after : null;
    return change(game, before, next, () => saveRegistro(account(session), target(gameId), registro, expected), registroMessages[action], options);
  }

  function remove(game: RegistroGameRef, registro: GameLog, before: GameRegistros): Undo {
    const registros = before.registros.filter(({ id }) => id !== registro.id);
    const status = latestRegistro(registros)?.status_after ?? null;
    return change(game, before, { status, registros }, () => removeRegistro(account(session), target(idOf(game)), registro.id), registroMessages.removed);
  }

  async function setWant(game: RegistroGameRef, want: boolean, options: SaveOptions = {}): Promise<boolean> {
    const gameId = idOf(game);
    const before = await load(gameId);
    if (before.status && before.status !== 'want') return false;
    const status: GameStatus | null = want ? 'want' : null;
    if (!options.quiet)
      show({
        message: want ? GAME_STATUS_LABELS.want : `Saiu de ${GAME_STATUS_LABELS.want}`,
        undo: () => void setWant(game, !want, { quiet: true }),
      });
    const next = { ...before, status };
    return commit(game, before, next, () => (session.isDemo ? Promise.resolve() : saveWant(account(session), target(gameId), want)), () => next).then(
      () => true,
      (error) => {
        show({ message: diaryErrorMessage(error), tone: 'error' });
        return false;
      },
    );
  }

  const defaultVisibility = () => queryClient.fetchQuery(diaryVisibilityQuery(session)).catch((): DiaryVisibility => 'public');

  return { load, cached, act, saveForm, remove, setWant, defaultVisibility };
}

export function useRegistroActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => registroActions(session, queryClient), [session, queryClient]);
}

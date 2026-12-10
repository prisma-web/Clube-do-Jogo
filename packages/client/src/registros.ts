import { useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  fetchAccountPreferences,
  fetchFollowedRegistros,
  fetchRegistros,
  removeRegistro,
  saveRegistro,
  saveWant,
  undoRegistro,
  type FollowedRegistro,
  type RegistroResult,
} from '@clube-do-jogo/data';
import {
  applyChange,
  diaryErrorMessage,
  formChange,
  GAME_STATUS_LABELS,
  instantChange,
  latestRegistro,
  registroMessages,
  todayISO,
  type DiaryVisibility,
  type GameLog,
  type GameRegistros,
  type GameStatus,
  type InstantActionId,
  type RegistroForm,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession, type ClientSession } from './session';

const NOTHING: GameRegistros = { status: null, registros: [] };
const demo = new Map<string, GameRegistros>();
const turns = new Map<string, number>();
const queue = new Map<string, Promise<unknown>>();

const bump = (gameId: string) => {
  const next = (turns.get(gameId) ?? 0) + 1;
  turns.set(gameId, next);
  return next;
};

function readRegistros(session: ClientSession, gameId: string): Promise<GameRegistros> {
  if (session.isDemo) return Promise.resolve(demo.get(gameId) ?? NOTHING);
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

export function useFollowedRegistros(gameId: string) {
  const session = useClientSession();
  return useQuery<FollowedRegistro[], Error>({
    queryKey: keys.followedRegistros(session, gameId),
    enabled: session.ready && !!session.userId && !session.isDemo && !!gameId,
    queryFn: () => fetchFollowedRegistros(account(session), gameId),
  });
}

export type Undo = () => Promise<void>;

export interface SaveOptions {
  onFail?: (message: string) => void;
  onSaved?: () => void;
  quiet?: boolean;
}

export function registroActions(session: ClientSession, queryClient: QueryClient) {
  const keyOf = (gameId: string) => keys.registros(session, gameId);
  const target = (gameId: string) => ({ userId: session.userId ?? '', gameId });
  const read = (gameId: string) => readRegistros(session, gameId);
  const load = (gameId: string) => queryClient.fetchQuery({ queryKey: keyOf(gameId), queryFn: () => read(gameId), staleTime: 30_000 });
  const cached = (gameId: string) => queryClient.getQueryData<GameRegistros>(keyOf(gameId));
  const { show, dismiss } = session.notify;

  function place(gameId: string, next: GameRegistros) {
    const state: GameRegistros = { status: next.status, registros: next.registros };
    if (session.isDemo) demo.set(gameId, state);
    queryClient.setQueryData<GameRegistros>(keyOf(gameId), state);
  }

  function settle(gameId: string) {
    if (session.isDemo) return;
    void queryClient.invalidateQueries({ queryKey: keys.diary(session), predicate: (q) => q.queryKey[3] !== 'registros' || q.queryKey[4] !== gameId });
    void queryClient.invalidateQueries({ queryKey: ['progress'] });
  }

  async function commit<T>(gameId: string, before: GameRegistros, next: GameRegistros, send: () => Promise<T>, onSaved: (result: T) => GameRegistros) {
    const turn = bump(gameId);
    place(gameId, next);
    const sending = (queue.get(gameId) ?? Promise.resolve()).then(send);
    queue.set(
      gameId,
      sending.catch(() => undefined),
    );
    try {
      const result = await sending;
      if (turns.get(gameId) === turn) place(gameId, onSaved(result));
      settle(gameId);
      return result;
    } catch (error) {
      place(gameId, await read(gameId).catch(() => before));
      throw error;
    }
  }

  function change(gameId: string, before: GameRegistros, next: GameRegistros, send: () => Promise<RegistroResult>, message: string, { onFail, onSaved, quiet }: SaveOptions = {}): Undo {
    const fail = (error: unknown) => show({ message: diaryErrorMessage(error), tone: 'error' });
    const sending = commit(gameId, before, next, session.isDemo ? () => Promise.resolve({ ...next, undo: null }) : send, (result) => result);
    sending.then(
      () => onSaved?.(),
      (error) => {
        if (!onFail) return fail(error);
        dismiss();
        onFail(diaryErrorMessage(error));
      },
    );
    const undo = () =>
      commit(
        gameId,
        next,
        before,
        async () => {
          const done = await sending.catch(() => null);
          return done?.undo ? undoRegistro(account(session), done.undo) : session.isDemo ? before : read(gameId);
        },
        (result) => result,
      ).then(
        () => undefined,
        (error) => fail(error),
      );
    if (!quiet) show({ message, undo: () => void undo() });
    return undo;
  }

  function saveForm(gameId: string, form: RegistroForm, before: GameRegistros, options?: SaveOptions): Undo {
    const registro = formChange(form);
    const next = applyChange(before.registros, registro, { userId: session.userId ?? '', gameId, visibility: form.visibility, now: new Date().toISOString() });
    return change(gameId, before, next, () => saveRegistro(account(session), target(gameId), registro, form.expectedStatus), registroMessages.saved, options);
  }

  async function act(gameId: string, action: InstantActionId, options?: SaveOptions & { status?: 'paused' }): Promise<Undo> {
    const before = await load(gameId);
    const latest = latestRegistro(before.registros);
    const registro = { ...instantChange(action, { latest, newId: session.newId(), today: todayISO() }), ...(options?.status && { status_after: options.status }) };
    const visibility = queryClient.getQueryData<DiaryVisibility>(keys.visibility(session)) ?? 'public';
    const next = applyChange(before.registros, registro, { userId: session.userId ?? '', gameId, visibility, now: new Date().toISOString() });
    const expected = latest?.id === registro.id ? latest.status_after : null;
    return change(gameId, before, next, () => saveRegistro(account(session), target(gameId), registro, expected), registroMessages[action], options);
  }

  function remove(gameId: string, registro: GameLog, before: GameRegistros): Undo {
    const registros = before.registros.filter(({ id }) => id !== registro.id);
    const status = latestRegistro(registros)?.status_after ?? null;
    return change(gameId, before, { status, registros }, () => removeRegistro(account(session), target(gameId), registro.id), registroMessages.removed);
  }

  async function setWant(gameId: string, want: boolean, options: SaveOptions = {}): Promise<boolean> {
    const before = await load(gameId);
    if (before.status && before.status !== 'want') return false;
    const status: GameStatus | null = want ? 'want' : null;
    if (!options.quiet)
      show({
        message: want ? GAME_STATUS_LABELS.want : `Saiu de ${GAME_STATUS_LABELS.want}`,
        undo: () => void setWant(gameId, !want, { quiet: true }),
      });
    const next = { ...before, status };
    return commit(gameId, before, next, () => (session.isDemo ? Promise.resolve() : saveWant(account(session), target(gameId), want)), () => next).then(
      () => true,
      (error) => {
        show({ message: diaryErrorMessage(error), tone: 'error' });
        return false;
      },
    );
  }

  const defaultVisibility = () =>
    session.isDemo
      ? Promise.resolve<DiaryVisibility>('public')
      : queryClient
          .fetchQuery({ queryKey: keys.visibility(session), queryFn: async () => (await fetchAccountPreferences(account(session), session.userId!)).diary_visibility, staleTime: 300_000 })
          .catch((): DiaryVisibility => 'public');

  return { load, cached, act, saveForm, remove, setWant, defaultVisibility };
}

export function useRegistroActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => registroActions(session, queryClient), [session, queryClient]);
}

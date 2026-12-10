import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  applyEventPatch,
  createBolaoSubmission,
  createBolaoVote,
  createPersonalPick,
  diaryErrorMessage,
  gameFromPersonalPick,
  gotyCopy,
  setBolaoSubmission,
  setBolaoVote,
  setCategoryWinner,
  setPersonalPick,
  type GotyEventPatch,
  type GotyFullState,
  type GotyPersonAnswers,
  type GotyPersonalPick,
  type GotySearchGameResult,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession, type ClientSession } from './session';

export function useGotyState(editionYear: number | undefined) {
  const session = useClientSession();
  return useQuery<GotyFullState, Error>({
    queryKey: keys.goty(session, editionYear ?? 0),
    enabled: session.ready && Boolean(session.userId) && editionYear !== undefined,
    queryFn: () => session.dataClient.goty.readFullState({ userId: session.userId!, isDemo: session.isDemo, editionYear: editionYear! }),
    staleTime: 20_000,
  });
}

export function useGotyPerson(editionYear: number | undefined, personId: string | null, enabled: boolean) {
  const session = useClientSession();
  return useQuery<GotyPersonAnswers | null, Error>({
    queryKey: keys.gotyPerson(session, editionYear ?? 0, personId ?? ''),
    enabled: enabled && session.ready && Boolean(session.userId) && Boolean(personId) && editionYear !== undefined,
    queryFn: () => session.dataClient.goty.readPerson(personId!, { isDemo: session.isDemo, editionYear: editionYear! }),
  });
}

export function useGotySearch(input: { query: string; includeAllYears: boolean; enabled: boolean }) {
  const session = useClientSession();
  return useQuery<GotySearchGameResult[], Error>({
    queryKey: keys.gotySearch(session, input.query, input.includeAllYears),
    enabled: input.enabled && session.ready && Boolean(session.userId),
    queryFn: () => session.dataClient.goty.searchGames({ query: input.query, includeAllYears: input.includeAllYears, isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}

export function useGotyWatch(editionYear: number | undefined) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { isDemo, ready, dataClient } = session;
  const key = keys.goty(session, editionYear ?? 0);
  const keyText = JSON.stringify(key);
  useEffect(() => {
    if (isDemo || !ready || editionYear === undefined) return;
    const queryKey = JSON.parse(keyText) as unknown[];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unwatch = dataClient.goty.watchEdition(editionYear, () => {
      clearTimeout(timer);
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey }), 500);
    });
    return () => {
      clearTimeout(timer);
      unwatch();
    };
  }, [dataClient, editionYear, isDemo, keyText, queryClient, ready]);
}

type Change = (state: GotyFullState) => GotyFullState;

export interface GotyActionDeps {
  queryClient: QueryClient;
  session: Pick<ClientSession, 'userId' | 'isDemo' | 'dataClient' | 'notify' | 'sessionEpoch'>;
  editionYear: number | undefined;
}

export function createGotyActions({ queryClient, session, editionYear }: GotyActionDeps) {
  const chains = new Map<string, Promise<unknown>>();
  const inFlight = new Set<string>();
  const serial = <T,>(id: string, task: () => Promise<T>): Promise<T> => {
    const next = (chains.get(id) ?? Promise.resolve()).catch(() => undefined).then(task);
    chains.set(id, next);
    void next.catch(() => undefined).finally(() => {
      if (chains.get(id) === next) chains.delete(id);
    });
    return next;
  };
  const queryKey = [...keys.goty(session, editionYear ?? 0)];
  const cardQueryKey = [...keys.gotyCard(session, editionYear ?? 0)];
  const userId = session.userId;
  const isDemo = session.isDemo;
  const goty = session.dataClient.goty;
  const read = () => queryClient.getQueryData<GotyFullState>(queryKey);
  const update = (change: Change) => queryClient.setQueryData<GotyFullState>(queryKey, (current) => (current ? change(current) : current));
  const fail = (error: unknown) => session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });

  async function optimistic(apply: () => void, rollback: () => void, operation: () => Promise<unknown>): Promise<boolean> {
    apply();
    try {
      await operation();
      return true;
    } catch (error) {
      rollback();
      fail(error);
      return false;
    }
  }

  function once<T>(id: string, task: () => Promise<T>, idle: T): Promise<T> {
    if (inFlight.has(id)) return Promise.resolve(idle);
    inFlight.add(id);
    return task().finally(() => inFlight.delete(id));
  }

  const ready = (): { userId: string; editionYear: number } | null =>
    userId && editionYear !== undefined ? { userId, editionYear } : null;

  function selectVote(categoryId: string, nomineeId: string): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    const current = read()?.bolaoVotes.find((vote) => vote.user_id === scope.userId && vote.category_id === categoryId);
    if (current?.nominee_id === nomineeId) return Promise.resolve(true);
    return once(`vote:${categoryId}:${nomineeId}`, () => {
      const previous = read()?.bolaoVotes.find((vote) => vote.user_id === scope.userId && vote.category_id === categoryId);
      const vote = createBolaoVote({ editionYear: scope.editionYear, userId: scope.userId, categoryId, nomineeId });
      update((state) => setBolaoVote(state, scope.userId, categoryId, vote));
      return serial(`vote:${categoryId}`, () =>
        optimistic(
          () => undefined,
          () => {
            update((state) =>
              state.bolaoVotes.some((item) => item.user_id === scope.userId && item.category_id === categoryId && item.nominee_id === nomineeId)
                ? setBolaoVote(state, scope.userId, categoryId, previous)
                : state,
            );
            void queryClient.invalidateQueries({ queryKey });
          },
          () => goty.saveBolaoVote({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, nomineeId }),
        ),
      ).then((saved) => {
        if (saved) void queryClient.invalidateQueries({ queryKey: cardQueryKey });
        return saved;
      });
    }, true);
  }

  function setConfirmation(confirm: boolean): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    return once('confirmation', async () => {
      const previous = read()?.bolaoSubmissions.find((item) => item.user_id === scope.userId);
      const submission = createBolaoSubmission({ editionYear: scope.editionYear, userId: scope.userId, confirm });
      const saved = await optimistic(
        () => update((state) => setBolaoSubmission(state, scope.userId, submission)),
        () => update((state) => setBolaoSubmission(state, scope.userId, previous)),
        () => goty.setBolaoConfirmation({ userId: scope.userId, isDemo, editionYear: scope.editionYear, confirm }),
      );
      if (saved) session.notify.show({ message: confirm ? gotyCopy.confirmedToast : gotyCopy.reopenedToast });
      return saved;
    }, false);
  }

  const replacePick = (scope: { userId: string }, categoryId: string, next: GotyPersonalPick | undefined) =>
    update((state) => setPersonalPick(state, scope.userId, categoryId, next));

  function savePick(categoryId: string, game: GotySearchGameResult): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    return once(`pick:${categoryId}`, () => {
      const previous = read()?.personalPicks.find((pick) => pick.user_id === scope.userId && pick.category_id === categoryId);
      const pick = createPersonalPick({ editionYear: scope.editionYear, userId: scope.userId, categoryId, game });
      return serial(`pick:${categoryId}`, () =>
        optimistic(
          () => replacePick(scope, categoryId, pick),
          () => replacePick(scope, categoryId, previous),
          () => goty.savePersonalPick({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, game }),
        ),
      );
    }, false);
  }

  function clearPick(categoryId: string): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    return once(`pick:${categoryId}`, async () => {
      const previous = read()?.personalPicks.find((pick) => pick.user_id === scope.userId && pick.category_id === categoryId);
      if (!previous) return false;
      const saved = await serial(`pick:${categoryId}`, () =>
        optimistic(
          () => replacePick(scope, categoryId, undefined),
          () => replacePick(scope, categoryId, previous),
          () => goty.clearPersonalPick({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId }),
        ),
      );
      if (saved)
        session.notify.show({
          message: gotyCopy.pickRemoved(previous.game_title),
          undo: () =>
            void serial(`pick:${categoryId}`, () =>
              optimistic(
                () => replacePick(scope, categoryId, previous),
                () => replacePick(scope, categoryId, undefined),
                () => goty.savePersonalPick({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, game: gameFromPersonalPick(previous) }),
              ),
            ),
        });
      return saved;
    }, false);
  }

  function updateEvent(patch: GotyEventPatch): Promise<boolean> {
    const scope = ready();
    const previous = read()?.event;
    if (!scope || !previous) return Promise.resolve(false);
    return serial('event', () =>
      optimistic(
        () => update((state) => applyEventPatch(state, patch)),
        () => update((state) => ({ ...state, event: previous })),
        () => goty.updateEventSettings({ userId: scope.userId, isDemo, editionYear: scope.editionYear, ...patch }),
      ),
    );
  }

  function setWinner(categoryId: string, winnerNomineeId: string | null): Promise<boolean> {
    const scope = ready();
    const previous = read()?.categories.find((category) => category.id === categoryId);
    if (!scope || !previous) return Promise.resolve(false);
    if ((previous.winner_nominee_id ?? null) === winnerNomineeId) return Promise.resolve(true);
    const now = new Date().toISOString();
    const write = (nomineeId: string | null, setAt: string | null, setBy: string | null) =>
      update((state) => setCategoryWinner(state, categoryId, { nomineeId, setAt, setBy }));
    return serial(`winner:${categoryId}`, () =>
      optimistic(
        () => write(winnerNomineeId, winnerNomineeId ? now : null, winnerNomineeId ? scope.userId : null),
        () => write(previous.winner_nominee_id, previous.winner_set_at, previous.winner_set_by),
        () => goty.setCategoryWinner({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, winnerNomineeId }),
      ),
    );
  }

  function syncCovers(options: { quiet?: boolean } = {}): Promise<number> {
    if (isDemo || editionYear === undefined) return Promise.resolve(0);
    return once('covers', async () => {
      try {
        const updated = await goty.resolveCovers(editionYear);
        if (updated) await queryClient.invalidateQueries({ queryKey });
        if (!options.quiet) session.notify.show({ message: updated ? gotyCopy.coversFound(updated) : gotyCopy.noNewCovers });
        return updated;
      } catch (error) {
        if (!options.quiet) session.notify.show({ message: diaryErrorMessage(error, gotyCopy.coversError), tone: 'error' });
        return 0;
      }
    }, 0);
  }

  return { selectVote, setConfirmation, savePick, clearPick, updateEvent, setWinner, syncCovers };
}

export function useGotyActions(editionYear: number | undefined) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => createGotyActions({ queryClient, session, editionYear }), [editionYear, queryClient, session]);
}

export type GotyActions = ReturnType<typeof useGotyActions>;

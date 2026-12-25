import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { GotyDataClient } from '@clube-do-jogo/data';
import {
  applyEventPatch,
  applyGotyResults,
  createBolaoSubmission,
  createBolaoVote,
  createLatestWrites,
  createPersonalPick,
  diaryErrorMessage,
  gameFromPersonalPick,
  GOTY_EVENT_FIELDS,
  gotyEventValue,
  gotyWinnerChangeOf,
  gotyCopy,
  setBolaoSubmission,
  setBolaoVote,
  setCategoryWinner,
  setPersonalPick,
  votesAreFinal,
  type GotyBolaoSubmission,
  type GotyBolaoVote,
  type GotyEventPatch,
  type GotyFullState,
  type GotyPersonAnswers,
  type GotyPersonalPick,
  type GotySearchGameResult,
  type GotyWinnerChange,
  type LatestWrite,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { patchQuery } from './query-cache';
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

export interface GotyRefresh {
  queryClient: QueryClient;
  goty: Pick<GotyDataClient, 'readResults'>;
  queryKey: readonly unknown[];
  editionYear: number;
  isCurrent: () => boolean;
}

export async function refreshGotyResults({ queryClient, goty, queryKey, editionYear, isCurrent }: GotyRefresh): Promise<void> {
  const before = queryClient.getQueryState<GotyFullState>(queryKey);
  if (before?.data && before.fetchStatus === 'idle' && !before.isInvalidated && votesAreFinal(before.data, before.dataUpdatedAt)) {
    const results = await goty.readResults(editionYear).catch(() => null);
    if (!isCurrent()) return;
    const next = results && queryClient.getQueryState(queryKey) === before ? applyGotyResults(before.data, results) : null;
    if (next) return void queryClient.setQueryData(queryKey, next, { updatedAt: before.dataUpdatedAt });
  }
  void queryClient.invalidateQueries({ queryKey });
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
    let latest = 0;
    const refresh = () => {
      const run = ++latest;
      void refreshGotyResults({ queryClient, goty: dataClient.goty, queryKey, editionYear, isCurrent: () => run === latest });
    };
    const unwatch = dataClient.goty.watchEdition(editionYear, () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 500);
    });
    return () => {
      latest = -1;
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
  const writes = createLatestWrites();
  const busy = new Set<string>();
  const queryKey = [...keys.goty(session, editionYear ?? 0)];
  const cardQueryKey = [...keys.gotyCard(session, editionYear ?? 0)];
  const userId = session.userId;
  const isDemo = session.isDemo;
  const goty = session.dataClient.goty;
  const read = () => queryClient.getQueryData<GotyFullState>(queryKey);
  const update = (change: Change) => patchQuery<GotyFullState>(queryClient, queryKey, change);
  const fail = (error: unknown) => session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
  const refetch = () => void queryClient.invalidateQueries({ queryKey });

  const write = <V,>(id: string, input: Omit<LatestWrite<V>, 'onError' | 'onRolledBack'>) =>
    writes.write(id, { ...input, onError: fail, onRolledBack: refetch });
  const pending = writes.pending;

  const ready = (): { userId: string; editionYear: number } | null =>
    userId && editionYear !== undefined ? { userId, editionYear } : null;

  function selectVote(categoryId: string, nomineeId: string): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    const mine = () => read()?.bolaoVotes.find((vote) => vote.user_id === scope.userId && vote.category_id === categoryId);
    if (mine()?.nominee_id === nomineeId) return Promise.resolve(true);
    return write(`vote:${categoryId}`, {
      value: createBolaoVote({ editionYear: scope.editionYear, userId: scope.userId, categoryId, nomineeId }) as GotyBolaoVote | undefined,
      current: mine,
      show: (vote) => update((state) => setBolaoVote(state, scope.userId, categoryId, vote)),
      send: () => goty.saveBolaoVote({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, nomineeId }),
      onSaved: () => void queryClient.invalidateQueries({ queryKey: cardQueryKey }),
    });
  }

  function setConfirmation(confirm: boolean): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    const mine = () => read()?.bolaoSubmissions.find((item) => item.user_id === scope.userId);
    if (Boolean(mine()?.confirmed_at) === confirm) return Promise.resolve(true);
    return write('confirmation', {
      value: createBolaoSubmission({ editionYear: scope.editionYear, userId: scope.userId, confirm }) as GotyBolaoSubmission | undefined,
      current: mine,
      show: (submission) => update((state) => setBolaoSubmission(state, scope.userId, submission)),
      send: () => goty.setBolaoConfirmation({ userId: scope.userId, isDemo, editionYear: scope.editionYear, confirm }),
      onSaved: () => session.notify.show({ message: confirm ? gotyCopy.confirmedToast : gotyCopy.reopenedToast }),
    });
  }

  const pickOf = (scope: { userId: string }, categoryId: string) =>
    read()?.personalPicks.find((pick) => pick.user_id === scope.userId && pick.category_id === categoryId);
  const showPick = (scope: { userId: string }, categoryId: string) => (next: GotyPersonalPick | undefined) =>
    update((state) => setPersonalPick(state, scope.userId, categoryId, next));

  function savePick(categoryId: string, game: GotySearchGameResult): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    return write(`pick:${categoryId}`, {
      value: createPersonalPick({ editionYear: scope.editionYear, userId: scope.userId, categoryId, game }) as GotyPersonalPick | undefined,
      current: () => pickOf(scope, categoryId),
      show: showPick(scope, categoryId),
      send: () => goty.savePersonalPick({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, game }),
    });
  }

  function clearPick(categoryId: string): Promise<boolean> {
    const scope = ready();
    if (!scope) return Promise.resolve(false);
    const previous = pickOf(scope, categoryId);
    if (!previous) return Promise.resolve(false);
    const id = `pick:${categoryId}`;
    return write(id, {
      value: undefined as GotyPersonalPick | undefined,
      current: () => pickOf(scope, categoryId),
      show: showPick(scope, categoryId),
      send: () => goty.clearPersonalPick({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId }),
      onSaved: () =>
        session.notify.show({
          message: gotyCopy.pickRemoved(previous.game_title),
          undo: () => {
            if (pending(id) || pickOf(scope, categoryId)) return;
            void write(id, {
              value: previous as GotyPersonalPick | undefined,
              current: () => pickOf(scope, categoryId),
              show: showPick(scope, categoryId),
              send: () => goty.savePersonalPick({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, game: gameFromPersonalPick(previous) }),
            });
          },
        }),
    });
  }

  function updateEvent(patch: GotyEventPatch): Promise<boolean> {
    const scope = ready();
    if (!scope || !read()) return Promise.resolve(false);
    const fields = GOTY_EVENT_FIELDS.filter((field) => patch[field] !== undefined);
    return Promise.all(
      fields.map((field) =>
        write(`event:${field}`, {
          value: patch[field] as unknown,
          current: () => gotyEventValue(read()?.event, field),
          show: (value) => update((state) => applyEventPatch(state, { [field]: value })),
          send: () => goty.updateEventSettings({ userId: scope.userId, isDemo, editionYear: scope.editionYear, [field]: patch[field] }),
        }),
      ),
    ).then((results) => results.every(Boolean));
  }

  function setWinner(categoryId: string, winnerNomineeId: string | null): Promise<boolean> {
    const scope = ready();
    const category = () => read()?.categories.find((item) => item.id === categoryId);
    const before = category();
    if (!scope || !before) return Promise.resolve(false);
    if ((before.winner_nominee_id ?? null) === winnerNomineeId) return Promise.resolve(true);
    const now = new Date().toISOString();
    return write<GotyWinnerChange>(`winner:${categoryId}`, {
      value: { nomineeId: winnerNomineeId, setAt: winnerNomineeId ? now : null, setBy: winnerNomineeId ? scope.userId : null },
      current: () => gotyWinnerChangeOf(category()),
      show: (value) => update((state) => setCategoryWinner(state, categoryId, value)),
      send: () => goty.setCategoryWinner({ userId: scope.userId, isDemo, editionYear: scope.editionYear, categoryId, winnerNomineeId }),
    });
  }

  function syncCovers(options: { quiet?: boolean } = {}): Promise<number> {
    if (isDemo || editionYear === undefined || busy.has('covers')) return Promise.resolve(0);
    busy.add('covers');
    return (async () => {
      try {
        const updated = await goty.resolveCovers(editionYear);
        if (updated) await queryClient.invalidateQueries({ queryKey });
        if (!options.quiet) session.notify.show({ message: updated ? gotyCopy.coversFound(updated) : gotyCopy.noNewCovers });
        return updated;
      } catch (error) {
        if (!options.quiet) session.notify.show({ message: diaryErrorMessage(error, gotyCopy.coversError), tone: 'error' });
        return 0;
      } finally {
        busy.delete('covers');
      }
    })();
  }

  return { selectVote, setConfirmation, savePick, clearPick, updateEvent, setWinner, syncCovers, pending };
}

export function useGotyActions(editionYear: number | undefined) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => createGotyActions({ queryClient, session, editionYear }), [editionYear, queryClient, session]);
}

export type GotyActions = ReturnType<typeof useGotyActions>;

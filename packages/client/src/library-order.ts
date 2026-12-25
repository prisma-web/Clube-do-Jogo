import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { EMPTY_LIBRARY_ORDER, fetchLibraryOrder, isOrderAbsent, placeShelfGames, saveListSort, saveShelfSort, type LibraryOrder } from '@clube-do-jogo/data';
import {
  diaryErrorMessage,
  freeOrderLabels,
  listOrderOf,
  NO_PLACEMENTS,
  placementMap,
  placementsAfterMove,
  shelfArrangement,
  withPlacements,
  type FreeOrderItem,
  type GameStatus,
  type LibraryList,
  type ListOrder,
  type ShelfArrangement,
  type ShelfOrder,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { writeQuery } from './query-cache';
import { account, useClientSession, type ClientSession } from './session';

const PENDING_PLACE = '9999-12-31T00:00:00.000Z';

export function useLibraryOrder(enabled = true) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const queryKey = keys.libraryOrder(session);
  return useQuery<LibraryOrder, Error>({
    queryKey,
    enabled: enabled && session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve(queryClient.getQueryData<LibraryOrder>(queryKey) ?? EMPTY_LIBRARY_ORDER) : fetchLibraryOrder(account(session), session.userId!)),
  });
}

export function useShelfArrangements(enabled = true): (list: LibraryList) => ShelfArrangement {
  const order = useLibraryOrder(enabled).data;
  const maps = useMemo(() => new Map(Object.entries(order?.placements ?? {}).map(([shelf, rows]) => [shelf, placementMap(rows)])), [order]);
  return useCallback((list: LibraryList) => shelfArrangement(list, order?.shelves[list], maps.get(list) ?? NO_PLACEMENTS), [order, maps]);
}

export function useListOrder(listId: string, own: boolean): ListOrder {
  const order = useLibraryOrder(own).data;
  return own ? listOrderOf(order?.lists[listId]) : 'free';
}

export function libraryOrderActions(session: ClientSession, queryClient: QueryClient) {
  const queryKey = keys.libraryOrder(session);
  const report = (error: unknown, message?: string) => session.notify.show({ message: message ?? diaryErrorMessage(error), tone: 'error' });
  const patch = (update: (order: LibraryOrder) => LibraryOrder) => writeQuery<LibraryOrder>(queryClient, queryKey, (current) => update(current ?? EMPTY_LIBRARY_ORDER));
  const pending = new Map<string, number>();
  let queue: Promise<unknown> = Promise.resolve();

  async function remember(send: () => Promise<void>, undo: () => void): Promise<boolean> {
    if (session.isDemo) return true;
    try {
      await send();
      return true;
    } catch (error) {
      if (isOrderAbsent(error)) return true;
      undo();
      report(error);
      return false;
    }
  }

  function setShelfSort(list: LibraryList, sort: ShelfOrder): Promise<boolean> {
    const before = queryClient.getQueryData<LibraryOrder>(queryKey)?.shelves[list];
    const apply = (value: string | undefined) => patch((order) => ({ ...order, shelves: { ...order.shelves, ...(value ? { [list]: value } : {}) } }));
    apply(sort);
    return remember(() => saveShelfSort(account(session), list, sort), () => apply(before));
  }

  function setListSort(listId: string, sort: ListOrder): Promise<boolean> {
    const before = queryClient.getQueryData<LibraryOrder>(queryKey)?.lists[listId];
    const apply = (value: string | undefined) => patch((order) => ({ ...order, lists: { ...order.lists, ...(value ? { [listId]: value } : {}) } }));
    apply(sort);
    return remember(() => saveListSort(account(session), listId, sort), () => apply(before));
  }

  function placeShelfGame(shelf: GameStatus, order: readonly FreeOrderItem[], movedId: string): Promise<boolean> {
    const current = placementMap(queryClient.getQueryData<LibraryOrder>(queryKey)?.placements[shelf] ?? []);
    const writes = placementsAfterMove(order, movedId, current);
    if (!writes.length) return Promise.resolve(false);
    patch((value) => ({ ...value, placements: { ...value.placements, [shelf]: [...withPlacements(current, writes, PENDING_PLACE).values()] } }));
    if (session.isDemo) return Promise.resolve(true);
    pending.set(shelf, (pending.get(shelf) ?? 0) + 1);
    const run = queue.then(async () => {
      try {
        const saved = await placeShelfGames(account(session), shelf, writes);
        return { saved };
      } catch (error) {
        return { error };
      }
    });
    queue = run;
    return run.then((outcome) => {
      const left = (pending.get(shelf) ?? 1) - 1;
      if (left) pending.set(shelf, left);
      else pending.delete(shelf);
      if ('error' in outcome) {
        if (isOrderAbsent(outcome.error)) return true;
        void queryClient.invalidateQueries({ queryKey });
        report(outcome.error, freeOrderLabels.saveFailed);
        return false;
      }
      if (!left) patch((value) => ({ ...value, placements: { ...value.placements, [shelf]: outcome.saved } }));
      return true;
    });
  }

  return { setShelfSort, setListSort, placeShelfGame };
}

export function useLibraryOrderActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => libraryOrderActions(session, queryClient), [session, queryClient]);
}

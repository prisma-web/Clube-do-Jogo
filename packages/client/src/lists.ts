import { useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createLatestSave, createList, deleteList, deleteListItem, fetchGameDescriptions, fetchListDetail, fetchListMemberships, fetchLists, fetchPersonCard, insertListItem, reorderList, saveListItemNote, updateList, type DiaryGame, type LatestSaveOutcome, type ListDetail, type ListEntry, type ListInput, type ListMembership, type ListSummary } from '@clube-do-jogo/data';
import { diaryErrorMessage, listCoverSummary, listItemAddedLabel, listItemRemovedLabel, listLabels, renumberListEntries, sameListOrder, withListEntry, withoutListEntry, type GameList, type PersonCard } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { patchQuery, writeQuery } from './query-cache';
import { account, reader, scopeOf, useClientSession, type ClientSession } from './session';

type Quiet = { quiet?: boolean };

const orderSaves = createLatestSave();

export function useLists(ownerId: string | null) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const queryKey = keys.lists(session, ownerId ?? '');
  return useQuery<ListSummary[], Error>({
    queryKey,
    enabled: session.ready && !!ownerId,
    queryFn: () => (session.isDemo ? Promise.resolve(queryClient.getQueryData<ListSummary[]>(queryKey) ?? []) : fetchLists(account(session), ownerId!)),
  });
}

type ListReader = Pick<ClientSession, 'userId' | 'dataClient' | 'dataPort'>;

export function readListDetail(session: ListReader, listId: string): Promise<ListDetail | null> {
  if (!session.userId) return session.dataClient.explore.readPublicList(listId);
  return fetchListDetail(reader(session, 'Entre na sua conta para continuar.'), listId);
}

export function useListDetail(listId: string) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const queryKey = keys.list(session, listId);
  return useQuery<ListDetail | null, Error>({
    queryKey,
    enabled: session.ready && !!listId,
    queryFn: () => {
      if (session.isDemo) return Promise.resolve(queryClient.getQueryData<ListDetail | null>(queryKey) ?? null);
      return readListDetail(session, listId);
    },
  });
}

export function useGameDescriptions(gameIds: readonly string[], enabled: boolean) {
  const session = useClientSession();
  return useQuery<Record<string, string>, Error>({
    queryKey: keys.gameDescriptions(session, gameIds),
    enabled: enabled && session.ready && !session.isDemo && !!session.userId && gameIds.length > 0,
    staleTime: Infinity,
    queryFn: () => fetchGameDescriptions(reader(session, 'Entre na sua conta para continuar.'), gameIds),
  });
}

export function listActions(session: ClientSession, queryClient: QueryClient) {
  const me = session.userId ?? '';
  const { show } = session.notify;
  const report = (error: unknown) => show({ message: diaryErrorMessage(error), tone: 'error' });
  const listsKey = keys.lists(session, me);
  const detailKey = (listId: string) => keys.list(session, listId);

  const patchLists = (update: (lists: ListSummary[]) => ListSummary[]) => patchQuery<ListSummary[]>(queryClient, listsKey, update);
  const patchListItems = (listId: string, update: (items: ListEntry[]) => ListEntry[]) => {
    let next: ListEntry[] | null = null;
    patchQuery<ListDetail | null>(queryClient, detailKey(listId), (detail) => {
      if (!detail) return detail;
      next = update(detail.items);
      return { ...detail, items: next };
    });
    const items = next as ListEntry[] | null;
    if (items) patchLists((lists) => lists.map((list) => (list.id === listId ? { ...list, ...listCoverSummary(items) } : list)));
  };
  const patchMembership = (gameId: string, listId: string, membership: ListMembership | null) =>
    patchQuery<ListMembership[]>(queryClient, keys.listMemberships(session, gameId), (current) => [...current.filter((item) => item.list_id !== listId), ...(membership ? [membership] : [])]);
  const nextPosition = (listId: string) => (queryClient.getQueryData<ListSummary[]>(listsKey)?.find((item) => item.id === listId)?.item_count ?? 0) + 1;
  const refetchList = (listId: string) => {
    void queryClient.invalidateQueries({ queryKey: detailKey(listId) });
    void queryClient.invalidateQueries({ queryKey: listsKey });
  };
  const refreshStats = () => {
    if (session.isDemo) return;
    void queryClient.invalidateQueries({ queryKey: keys.stats(session, me) });
    void queryClient.invalidateQueries({ queryKey: ['club', ...scopeOf(session)], predicate: ({ queryKey }) => queryKey[4] === 'badges' });
  };
  const myCard = async (): Promise<PersonCard | null> =>
    session.isDemo ? { id: me, name: listLabels.you, avatar_url: null, avatar_crop: null } : fetchPersonCard(account(session), me).catch(() => null);

  async function addList(input: ListInput): Promise<GameList> {
    const now = new Date().toISOString();
    const list: GameList = session.isDemo ? { id: session.newId(), owner_id: me, ...input, created_at: now, updated_at: now } : await createList(account(session), input);
    const created: ListSummary = { ...list, item_count: 0, covers: [] };
    if (session.isDemo) writeQuery<ListSummary[]>(queryClient, listsKey, (lists) => [created, ...(lists ?? [])]);
    else patchLists((lists) => [created, ...lists]);
    writeQuery<ListDetail | null>(queryClient, detailKey(list.id), { list, owner: await myCard(), items: [] });
    refreshStats();
    return list;
  }

  async function editList(list: GameList, input: ListInput): Promise<void> {
    if (!session.isDemo) await updateList(account(session), list.id, input);
    patchQuery<ListDetail | null>(queryClient, detailKey(list.id), (detail) => (detail ? { ...detail, list: { ...detail.list, ...input } } : detail));
    patchLists((lists) => lists.map((item) => (item.id === list.id ? { ...item, ...input } : item)));
    show({ message: listLabels.updated });
  }

  async function removeList(list: GameList): Promise<boolean> {
    try {
      if (!session.isDemo) await deleteList(account(session), list.id);
    } catch (error) {
      report(error);
      return false;
    }
    patchLists((lists) => lists.filter((item) => item.id !== list.id));
    queryClient.removeQueries({ queryKey: detailKey(list.id) });
    show({ message: listLabels.deleted });
    refreshStats();
    return true;
  }

  async function removeListItem(list: GameList, entry: ListEntry, { quiet }: Quiet = {}): Promise<boolean> {
    patchListItems(list.id, (items) => withoutListEntry(items, entry.game.id));
    patchMembership(entry.game.id, list.id, null);
    try {
      if (!session.isDemo) await deleteListItem(account(session), list.id, entry.game.id);
    } catch (error) {
      patchListItems(list.id, (items) => [...items, entry].sort((a, b) => a.position - b.position));
      patchMembership(entry.game.id, list.id, { list_id: list.id, position: entry.position, note: entry.note });
      report(error);
      return false;
    }
    if (!quiet)
      show({
        message: listItemRemovedLabel(entry.game.title),
        undo: () => void addListItem(list, entry.game, { quiet: true, position: entry.position, note: entry.note }),
      });
    return true;
  }

  async function addListItem(list: GameList, game: DiaryGame, { quiet, position, note = null }: Quiet & { position?: number; note?: string | null } = {}): Promise<boolean> {
    let entry: ListEntry | null = null;
    let duplicate = false;
    const placedAt = position ?? (list.ranked ? nextPosition(list.id) : 1);
    patchListItems(list.id, (items) => {
      const added = withListEntry<ListEntry>(items, { game, note, added_at: new Date().toISOString() }, position, !list.ranked);
      entry = added.entry;
      duplicate = !added.entry;
      return added.items;
    });
    if (duplicate) {
      report({ code: '23505', message: 'game_list_items' });
      return false;
    }
    patchMembership(game.id, list.id, { list_id: list.id, position: (entry as ListEntry | null)?.position ?? placedAt, note });
    try {
      const placed = session.isDemo || (await insertListItem(account(session), list.id, game.id, { ...(position ? { position } : {}), ...(note ? { note } : {}) }));
      if (!placed) refetchList(list.id);
    } catch (error) {
      patchListItems(list.id, (items) => withoutListEntry(items, game.id));
      patchMembership(game.id, list.id, null);
      report(error);
      return false;
    }
    const added: ListEntry = (entry as ListEntry | null) ?? { game, note, position: placedAt };
    if (!quiet)
      show({
        message: listItemAddedLabel(list.title),
        undo: () => void removeListItem(list, added, { quiet: true }),
      });
    return true;
  }

  async function setListItemNote(list: GameList, entry: ListEntry, note: string | null): Promise<boolean> {
    const apply = (value: string | null) => patchListItems(list.id, (items) => items.map((item) => (item.game.id === entry.game.id ? { ...item, note: value } : item)));
    apply(note);
    try {
      if (!session.isDemo) await saveListItemNote(account(session), list.id, entry.game.id, note);
    } catch (error) {
      apply(entry.note);
      report(error);
      return false;
    }
    return true;
  }

  async function setListOrder(list: GameList, next: readonly ListEntry[], previous: readonly ListEntry[], { quiet }: Quiet = {}): Promise<boolean> {
    if (sameListOrder(next, previous)) return false;
    patchListItems(list.id, () => renumberListEntries(next));
    const order = next.map((item) => item.game.id);
    const outcome: LatestSaveOutcome = session.isDemo ? { status: 'saved' } : await orderSaves(list.id, () => reorderList(account(session), list.id, order));
    if (outcome.status === 'failed') {
      refetchList(list.id);
      report(outcome.error);
      return false;
    }
    if (outcome.status === 'superseded') return true;
    if (!quiet) show({ message: listLabels.reordered, undo: () => void setListOrder(list, previous, renumberListEntries(next), { quiet: true }) });
    return true;
  }

  return { addList, editList, removeList, addListItem, removeListItem, setListItemNote, setListOrder };
}

export function useListActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => listActions(session, queryClient), [session, queryClient]);
}

export function useListMemberships(gameId: string, enabled: boolean) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const queryKey = keys.listMemberships(session, gameId);
  return useQuery<ListMembership[], Error>({
    queryKey,
    enabled: enabled && session.ready && !!session.userId && !!gameId,
    queryFn: () => (session.isDemo ? Promise.resolve(queryClient.getQueryData<ListMembership[]>(queryKey) ?? []) : fetchListMemberships(account(session), session.userId!, gameId)),
  });
}

export function listMembershipActions(session: ClientSession, queryClient: QueryClient, game: DiaryGame) {
  const actions = listActions(session, queryClient);
  const key = keys.listMemberships(session, game.id);
  const pending = new Set<string>();
  const settle = () => {
    if (session.isDemo) return;
    void queryClient.invalidateQueries({ queryKey: keys.lists(session, session.userId ?? '') });
    void queryClient.invalidateQueries({ queryKey: key });
  };
  const once = async (listId: string, run: () => Promise<boolean>) => {
    if (pending.has(listId)) return false;
    pending.add(listId);
    try {
      return await run();
    } finally {
      pending.delete(listId);
      settle();
    }
  };
  const toggle = (list: ListSummary) => {
    const memberships = queryClient.getQueryData<ListMembership[]>(key);
    if (!memberships) return Promise.resolve(false);
    const existing = memberships.find((item) => item.list_id === list.id);
    return once(list.id, () => (existing ? actions.removeListItem(list, { game, position: existing.position, note: existing.note }) : actions.addListItem(list, game)));
  };
  const addToNew = (list: GameList) => once(list.id, () => actions.addListItem(list, game));
  return { toggle, addToNew };
}

export function useListMembershipActions(game: DiaryGame) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => listMembershipActions(session, queryClient, game), [game, queryClient, session]);
}

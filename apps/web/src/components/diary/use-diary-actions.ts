"use client";

import { useMemo } from "react";
import {
  GAME_STATUS_LABELS,
  type GameList,
  type GameLog,
  type GameStatus,
  type ProfileStats,
} from "@clube-do-jogo/domain";
import { useToast } from "@/components/ui/toast";
import {
  createList,
  deleteList,
  deleteListItem,
  deleteLog,
  diaryErrorMessage,
  diaryKeys,
  fetchFriendActivity,
  fetchGameDiary,
  fetchProfileStats,
  fetchShelves,
  insertListItem,
  insertLog,
  logSetsStatus,
  reorderList,
  saveFavorite,
  saveFavoriteHighlights,
  saveFollow,
  saveListItemNote,
  saveStatus,
  sortFavorites,
  updateList,
  updateLog,
  upsertEntry,
  type DiaryEntry,
  type DiaryGame,
  type DiaryPage,
  type FavoriteEntry,
  type FollowGraph,
  type GameDiary,
  type ListDetail,
  type ListEntry,
  type ListInput,
  type ListSummary,
  type LogInput,
  type ShelfEntry,
} from "@/lib/diary";
import { setQueryData } from "@/hooks/use-stale-query";
import { patchQuery, refreshQuery, useDiary } from "./scope";

type Quiet = { quiet?: boolean };

function shelfWith(entries: ShelfEntry[], game: DiaryGame, status: GameStatus | null, marks: Partial<ShelfEntry> = {}): ShelfEntry[] {
  const existing = entries.find((entry) => entry.game.id === game.id);
  const rest = entries.filter((entry) => entry.game.id !== game.id);
  if (!status) return rest;
  return [
    { game, rating: existing?.rating ?? null, liked: existing?.liked ?? false, ...marks, status, updated_at: new Date().toISOString() },
    ...rest,
  ];
}

function highlightsWith(entries: FavoriteEntry[], games: readonly DiaryGame[]): FavoriteEntry[] {
  const positions = new Map(games.map((game, index) => [game.id, index + 1]));
  const known = new Set(entries.map((entry) => entry.game.id));
  const next = entries.map((entry) => ({ ...entry, position: positions.get(entry.game.id) ?? null }));
  for (const game of games)
    if (!known.has(game.id)) next.push({ game, position: positions.get(game.id)!, created_at: new Date().toISOString() });
  return sortFavorites(next);
}

function renumber(items: readonly ListEntry[]): ListEntry[] {
  return items.map((item, index) => ({ ...item, position: index + 1 }));
}

/**
 * Every diary write, with its cache updates. Quick, reversible actions (status, favorites, follow,
 * list items, order, deleting a log) are optimistic: the cached data changes first, a failure
 * reverts only that change, and a toast offers "Desfazer". Forms (a log, a list) wait for the
 * server so nothing typed is lost; those functions throw and the form shows the message.
 */
export function useDiaryActions() {
  const { supabase, userId, isDemo, cacheKey, me: myCard } = useDiary();
  const { show } = useToast();

  return useMemo(() => {
    const me = userId || "";
    const report = (error: unknown) => show({ message: diaryErrorMessage(error), tone: "error" });
    const refreshStats = (id = me) => void refreshQuery(cacheKey(diaryKeys.stats(id)), () => fetchProfileStats(supabase, id));
    const refreshGame = (gameId: string) => {
      if (isDemo) return;
      void refreshQuery(cacheKey(diaryKeys.game(gameId)), () => fetchGameDiary(supabase, me, gameId));
      void refreshQuery(cacheKey(diaryKeys.shelves(me)), () => fetchShelves(supabase, me));
    };
    const patchLogs = (update: (entries: DiaryEntry[]) => DiaryEntry[]) =>
      patchQuery<DiaryPage>(cacheKey(diaryKeys.logs(me)), (page) => ({ ...page, entries: update(page.entries) }));
    const patchGame = (gameId: string, update: (diary: GameDiary) => GameDiary) =>
      patchQuery<GameDiary>(cacheKey(diaryKeys.game(gameId)), update);
    const patchShelves = (update: (entries: ShelfEntry[]) => ShelfEntry[]) =>
      patchQuery<ShelfEntry[]>(cacheKey(diaryKeys.shelves(me)), update);
    const patchLists = (update: (lists: ListSummary[]) => ListSummary[]) =>
      patchQuery<ListSummary[]>(cacheKey(diaryKeys.lists(me)), update);
    const patchList = (listId: string, update: (detail: ListDetail) => ListDetail) =>
      patchQuery<ListDetail | null>(cacheKey(diaryKeys.list(listId)), (detail) => (detail ? update(detail) : detail));
    const patchListItems = async (listId: string, update: (items: ListEntry[]) => ListEntry[]) => {
      let next: ListEntry[] | null = null;
      await patchList(listId, (detail) => {
        next = update(detail.items);
        return { ...detail, items: next };
      });
      const items = next as ListEntry[] | null;
      if (items)
        await patchLists((lists) =>
          lists.map((list) =>
            list.id === listId ? { ...list, item_count: items.length, covers: items.slice(0, 5).map((item) => item.game) } : list,
          ),
        );
    };

    /** Writes one log into the cached diary, the game's own diary and, when it decides the status, the shelves. */
    async function placeLog(entry: DiaryEntry) {
      await patchLogs((entries) => upsertEntry(entries, entry));
      let applies = Boolean(entry.status_after);
      await patchGame(entry.game_id, (diary) => {
        applies = logSetsStatus(entry, diary.logs);
        return { status: applies ? entry.status_after : diary.status, logs: upsertEntry(diary.logs, entry as GameLog) };
      });
      if (applies && entry.status_after)
        await patchShelves((entries) => shelfWith(entries, entry.game, entry.status_after, { rating: entry.rating, liked: entry.liked }));
    }

    async function setStatus(game: DiaryGame, next: GameStatus | null, previous: GameStatus | null, { quiet }: Quiet = {}): Promise<boolean> {
      if (!me || next === previous) return false;
      const apply = async (status: GameStatus | null) => {
        await patchShelves((entries) => shelfWith(entries, game, status));
        await patchGame(game.id, (diary) => ({ ...diary, status }));
      };
      await apply(next);
      try {
        if (!isDemo) await saveStatus(supabase, me, game.id, next);
      } catch (error) {
        await apply(previous);
        report(error);
        return false;
      }
      if (!quiet)
        show({
          message: next ? `${GAME_STATUS_LABELS[next]}: ${game.title}` : `Status removido: ${game.title}`,
          undo: () => void setStatus(game, previous, next, { quiet: true }),
        });
      refreshStats();
      return true;
    }

    async function removeLog(entry: DiaryEntry, { quiet, restoreStatus }: Quiet & { restoreStatus?: GameStatus | null } = {}): Promise<boolean> {
      await patchLogs((entries) => entries.filter((item) => item.id !== entry.id));
      await patchGame(entry.game_id, (diary) => ({ ...diary, logs: diary.logs.filter((item) => item.id !== entry.id) }));
      try {
        if (!isDemo) await deleteLog(supabase, entry.id);
        // Undoing a new log also puts back the status the game had before it.
        if (restoreStatus !== undefined) await setStatus(entry.game, restoreStatus, entry.status_after, { quiet: true });
      } catch (error) {
        await placeLog(entry);
        report(error);
        return false;
      }
      if (!quiet) show({ message: "Registro excluído", undo: () => void restoreLog(entry) });
      refreshStats();
      refreshGame(entry.game_id);
      return true;
    }

    async function restoreLog(entry: DiaryEntry) {
      try {
        if (!isDemo) await insertLog(supabase, entry);
        await placeLog(entry);
        refreshStats();
        refreshGame(entry.game_id);
      } catch (error) {
        report(error);
      }
    }

    /** Saves a new log. Throws the backend error: the form stays open and shows it. */
    async function createLog(game: DiaryGame, input: LogInput, previousStatus: GameStatus | null): Promise<DiaryEntry> {
      const now = new Date().toISOString();
      const entry: DiaryEntry = { id: crypto.randomUUID(), user_id: me, game_id: game.id, ...input, created_at: now, updated_at: now, game };
      if (!isDemo) await insertLog(supabase, entry);
      await placeLog(entry);
      show({
        message: `Registrado: ${game.title}`,
        undo: () => void removeLog(entry, { quiet: true, restoreStatus: entry.status_after ? previousStatus : undefined }),
      });
      refreshStats();
      refreshGame(game.id);
      return entry;
    }

    /** Saves changes to a log. Throws the backend error for the form. */
    async function editLog(entry: DiaryEntry, input: LogInput): Promise<DiaryEntry> {
      if (!isDemo) await updateLog(supabase, entry.id, input);
      const next: DiaryEntry = { ...entry, ...input, updated_at: new Date().toISOString() };
      await placeLog(next);
      show({ message: "Registro atualizado" });
      refreshStats();
      refreshGame(entry.game_id);
      return next;
    }

    /** The profile's four highlights, in order. */
    async function setHighlights(games: readonly DiaryGame[], previous: readonly DiaryGame[], { quiet }: Quiet = {}): Promise<boolean> {
      const key = cacheKey(diaryKeys.favorites(me));
      let created: DiaryGame[] = [];
      await patchQuery<FavoriteEntry[]>(key, (entries) => {
        const known = new Set(entries.map((entry) => entry.game.id));
        created = games.filter((game) => !known.has(game.id));
        return highlightsWith(entries, games);
      });
      try {
        if (!isDemo) await saveFavoriteHighlights(supabase, games.map((game) => game.id));
      } catch (error) {
        await patchQuery<FavoriteEntry[]>(key, (entries) =>
          highlightsWith(entries, previous).filter((entry) => !created.some((game) => game.id === entry.game.id)),
        );
        report(error);
        return false;
      }
      if (!quiet)
        show({
          message: "Favoritos do perfil atualizados",
          undo: () =>
            void (async () => {
              if (!(await setHighlights(previous, games, { quiet: true }))) return;
              // Games that only became favorites through this change stop being favorites.
              for (const game of created) await setFavorite(game, false, { quiet: true });
            })(),
        });
      return true;
    }

    async function setFavorite(game: DiaryGame, favorite: boolean, { quiet }: Quiet = {}): Promise<boolean> {
      const key = cacheKey(diaryKeys.favorites(me));
      let removed: FavoriteEntry | undefined;
      await patchQuery<FavoriteEntry[]>(key, (entries) => {
        removed = entries.find((entry) => entry.game.id === game.id);
        const rest = entries.filter((entry) => entry.game.id !== game.id);
        return favorite ? sortFavorites([...rest, removed || { game, position: null, created_at: new Date().toISOString() }]) : rest;
      });
      try {
        if (!isDemo) await saveFavorite(supabase, me, game.id, favorite);
      } catch (error) {
        await patchQuery<FavoriteEntry[]>(key, (entries) => {
          const rest = entries.filter((entry) => entry.game.id !== game.id);
          return favorite ? rest : sortFavorites(removed ? [...rest, removed] : rest);
        });
        report(error);
        return false;
      }
      if (!quiet)
        show({
          message: favorite ? `Favorito: ${game.title}` : `Removido dos favoritos: ${game.title}`,
          undo: () => void setFavorite(game, !favorite, { quiet: true }),
        });
      return true;
    }

    async function setFollow(person: { id: string; name?: string | null }, follow: boolean, { quiet }: Quiet = {}): Promise<boolean> {
      if (!me || person.id === me) return false;
      const apply = async (following: boolean) => {
        let changed = false;
        await patchQuery<FollowGraph>(cacheKey(diaryKeys.follows), (graph) => {
          changed = graph.following.includes(person.id) !== following;
          const rest = graph.following.filter((id) => id !== person.id);
          return { ...graph, following: following ? [...rest, person.id] : rest };
        });
        const step = following ? 1 : -1;
        await patchQuery<ProfileStats>(cacheKey(diaryKeys.stats(person.id)), (stats) =>
          stats.visible && stats.is_following !== following
            ? { ...stats, is_following: following, followers: Math.max(0, stats.followers + step) }
            : stats,
        );
        if (changed)
          await patchQuery<ProfileStats>(cacheKey(diaryKeys.stats(me)), (stats) =>
            stats.visible ? { ...stats, following: Math.max(0, stats.following + step) } : stats,
          );
      };
      await apply(follow);
      try {
        if (!isDemo) await saveFollow(supabase, person.id, follow);
      } catch (error) {
        await apply(!follow);
        report(error);
        return false;
      }
      const name = person.name || "esta pessoa";
      if (!quiet)
        show({
          message: follow ? `Você segue ${name}` : `Você deixou de seguir ${name}`,
          undo: () => void setFollow(person, !follow, { quiet: true }),
        });
      if (!isDemo) {
        void refreshQuery(cacheKey(diaryKeys.friends), () => fetchFriendActivity(supabase));
        refreshStats(person.id);
      }
      return true;
    }

    /** Creates a list. Throws the backend error for the form. */
    async function addList(input: ListInput): Promise<GameList> {
      const now = new Date().toISOString();
      const list: GameList = isDemo
        ? { id: crypto.randomUUID(), owner_id: me, ...input, created_at: now, updated_at: now }
        : await createList(supabase, input);
      await patchLists((lists) => [{ ...list, item_count: 0, covers: [] }, ...lists]);
      // The new list opens right away: its (empty) detail is known without a request.
      setQueryData<ListDetail | null>(cacheKey(diaryKeys.list(list.id)), { list, owner: myCard, items: [] });
      refreshStats();
      return list;
    }

    /** Saves a list's title, description, type and visibility. Throws the backend error for the form. */
    async function editList(list: GameList, input: ListInput): Promise<void> {
      if (!isDemo) await updateList(supabase, list.id, input);
      await patchList(list.id, (detail) => ({ ...detail, list: { ...detail.list, ...input } }));
      await patchLists((lists) => lists.map((item) => (item.id === list.id ? { ...item, ...input } : item)));
      show({ message: "Lista atualizada" });
    }

    /** Deletes a list (after a confirmation: it cannot be undone). */
    async function removeList(list: GameList): Promise<boolean> {
      try {
        if (!isDemo) await deleteList(supabase, list.id);
      } catch (error) {
        report(error);
        return false;
      }
      await patchLists((lists) => lists.filter((item) => item.id !== list.id));
      show({ message: "Lista excluída" });
      refreshStats();
      return true;
    }

    async function removeListItem(list: GameList, entry: ListEntry, { quiet }: Quiet = {}): Promise<boolean> {
      await patchListItems(list.id, (items) => items.filter((item) => item.game.id !== entry.game.id));
      try {
        if (!isDemo) await deleteListItem(supabase, list.id, entry.game.id);
      } catch (error) {
        await patchListItems(list.id, (items) => [...items, entry].sort((a, b) => a.position - b.position));
        report(error);
        return false;
      }
      if (!quiet)
        show({
          message: `Removido da lista: ${entry.game.title}`,
          undo: () => void addListItem(list, entry.game, { quiet: true, position: entry.position, note: entry.note }),
        });
      return true;
    }

    async function addListItem(
      list: GameList,
      game: DiaryGame,
      { quiet, position, note = null }: Quiet & { position?: number; note?: string | null } = {},
    ): Promise<boolean> {
      let entry: ListEntry | null = null;
      let duplicate = false;
      await patchListItems(list.id, (items) => {
        duplicate = items.some((item) => item.game.id === game.id);
        if (duplicate) return items;
        entry = { game, note, position: position ?? (items[items.length - 1]?.position ?? 0) + 1 };
        return [...items, entry].sort((a, b) => a.position - b.position);
      });
      if (duplicate) {
        report({ code: "23505", message: "game_list_items" });
        return false;
      }
      try {
        if (!isDemo) await insertListItem(supabase, list.id, game.id, { ...(position ? { position } : {}), ...(note ? { note } : {}) });
      } catch (error) {
        await patchListItems(list.id, (items) => items.filter((item) => item.game.id !== game.id));
        report(error);
        return false;
      }
      const added = entry as ListEntry | null;
      if (!quiet)
        show({
          message: `Adicionado a ${list.title}`,
          undo: () => void (added && removeListItem(list, added, { quiet: true })),
        });
      return true;
    }

    async function setListItemNote(list: GameList, entry: ListEntry, note: string | null): Promise<boolean> {
      const apply = (value: string | null) =>
        patchListItems(list.id, (items) => items.map((item) => (item.game.id === entry.game.id ? { ...item, note: value } : item)));
      await apply(note);
      try {
        if (!isDemo) await saveListItemNote(supabase, list.id, entry.game.id, note);
      } catch (error) {
        await apply(entry.note);
        report(error);
        return false;
      }
      return true;
    }

    /** Saves a new order (every game of the list). */
    async function setListOrder(list: GameList, next: readonly ListEntry[], previous: readonly ListEntry[], { quiet }: Quiet = {}): Promise<boolean> {
      if (next.every((item, index) => item.game.id === previous[index]?.game.id)) return false;
      await patchListItems(list.id, () => renumber(next));
      try {
        if (!isDemo) await reorderList(supabase, list.id, next.map((item) => item.game.id));
      } catch (error) {
        await patchListItems(list.id, () => [...previous]);
        report(error);
        return false;
      }
      if (!quiet)
        show({ message: "Ordem da lista atualizada", undo: () => void setListOrder(list, previous, renumber(next), { quiet: true }) });
      return true;
    }

    return {
      createLog,
      editLog,
      removeLog,
      setStatus,
      setHighlights,
      setFavorite,
      setFollow,
      addList,
      editList,
      removeList,
      addListItem,
      removeListItem,
      setListItemNote,
      setListOrder,
    };
  }, [cacheKey, isDemo, myCard, show, supabase, userId]);
}

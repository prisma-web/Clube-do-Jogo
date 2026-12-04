"use client";

import { useMemo } from "react";
import {
  GAME_STATUS_LABELS,
  followResultLabel,
  followState,
  sortFavorites,
  type FollowState,
  type GameList,
  type GameLog,
  type GameStatus,
  type ProfileStats,
} from "@clube-do-jogo/domain";
import { addFavorite, removeFavorite, saveFavoriteArrangement, saveFollow, type FavoritePlace, type FollowGraph } from "@clube-do-jogo/data";
import { useToast } from "@/components/ui/toast";
import {
  createList,
  deleteList,
  deleteListItem,
  deleteLog,
  diaryErrorMessage,
  diaryKeys,
  fetchFavorites,
  fetchGameDiary,
  fetchProfileStats,
  fetchPublicProfile,
  fetchShelves,
  insertListItem,
  insertLog,
  logSetsStatus,
  reorderList,
  saveListItemNote,
  saveStatus,
  updateList,
  updateLog,
  upsertEntry,
  type DiaryEntry,
  type DiaryGame,
  type DiaryPage,
  type FavoriteEntry,
  type GameDiary,
  type ListDetail,
  type ListEntry,
  type ListInput,
  type ListSummary,
  type LogInput,
  type PublicProfile,
  type ShelfEntry,
} from "@/lib/diary";
import { invalidateStaleQueries, setQueryData } from "@/hooks/use-stale-query";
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

function arranged(entries: readonly FavoriteEntry[]): FavoriteEntry[] {
  let place = 0;
  return entries.map((entry) => ({ ...entry, position: entry.hidden ? null : ++place }));
}

function renumber(items: readonly ListEntry[]): ListEntry[] {
  return items.map((item, index) => ({ ...item, position: index + 1 }));
}

export function useDiaryActions() {
  const { supabase, userId, isDemo, cacheKey, me: myCard } = useDiary();
  const { show } = useToast();

  return useMemo(() => {
    const me = userId || "";
    const report = (error: unknown) => show({ message: diaryErrorMessage(error), tone: "error" });
    const refreshStats = (id = me) => {
      if (id === me) invalidateStaleQueries("club-badges:");
      void refreshQuery(cacheKey(diaryKeys.stats(id)), () => fetchProfileStats(supabase, id));
    };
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

    async function editLog(entry: DiaryEntry, input: LogInput): Promise<DiaryEntry> {
      if (!isDemo) await updateLog(supabase, entry.id, input);
      const next: DiaryEntry = { ...entry, ...input, updated_at: new Date().toISOString() };
      await placeLog(next);
      show({ message: "Registro atualizado" });
      refreshStats();
      refreshGame(entry.game_id);
      return next;
    }

    async function arrangeFavorites(next: readonly FavoriteEntry[], previous: readonly FavoriteEntry[], { quiet }: Quiet = {}): Promise<boolean> {
      const key = cacheKey(diaryKeys.favorites(me));
      const idsOf = (entries: readonly FavoriteEntry[]) => entries.map((entry) => entry.game.id);
      const known = new Set(idsOf(previous));
      const listed = new Set(idsOf(next));
      const added = next.filter((entry) => !known.has(entry.game.id));
      await patchQuery<FavoriteEntry[]>(key, (entries) =>
        sortFavorites([
          ...arranged(next),
          ...entries.filter((entry) => !listed.has(entry.game.id)).map((entry) => ({ ...entry, position: null })),
        ]),
      );
      try {
        if (!isDemo)
          await saveFavoriteArrangement(supabase, me, {
            added: idsOf(added),
            shown: idsOf(next.filter((entry) => !entry.hidden)),
            hidden: idsOf(next.filter((entry) => entry.hidden)),
          });
      } catch (error) {
        await patchQuery<FavoriteEntry[]>(key, () => [...previous]);
        void refreshQuery(key, () => fetchFavorites(supabase, me));
        report(error);
        return false;
      }
      if (!quiet)
        show({
          message: "Favoritos do perfil atualizados",
          undo: () =>
            void (async () => {
              if (!(await arrangeFavorites(previous, next, { quiet: true }))) return;
              for (const entry of added) await setFavorite(entry.game, false, { quiet: true });
            })(),
        });
      return true;
    }

    async function setFavorite(
      game: DiaryGame,
      favorite: boolean,
      { quiet, restored }: Quiet & { restored?: FavoritePlace | null } = {},
    ): Promise<{ removed: FavoritePlace | null } | false> {
      const key = cacheKey(diaryKeys.favorites(me));
      let removed: FavoriteEntry | undefined;
      let place: FavoritePlace | null = null;
      await patchQuery<FavoriteEntry[]>(key, (entries) => {
        removed = entries.find((entry) => entry.game.id === game.id);
        const rest = entries.filter((entry) => entry.game.id !== game.id);
        return favorite ? sortFavorites([...rest, removed || { position: null, created_at: new Date().toISOString(), ...restored, game }]) : rest;
      });
      try {
        if (isDemo) place = removed ?? null;
        else if (favorite) await addFavorite(supabase, me, game.id, restored);
        else place = await removeFavorite(supabase, me, game.id);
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
          undo: () => void setFavorite(game, !favorite, { quiet: true, restored: place }),
        });
      return { removed: place };
    }

    async function setFollow(person: { id: string; name?: string | null; locked?: boolean }, follow: boolean, { quiet }: Quiet = {}): Promise<boolean> {
      if (!me || person.id === me) return false;
      const { id, locked } = person;
      const apply = async (next: FollowState): Promise<FollowState> => {
        const following = next === "following";
        let before: FollowState | null = null;
        await patchQuery<FollowGraph>(cacheKey(diaryKeys.follows), (graph) => {
          before = followState({ following: graph.following.includes(id), requested: graph.requested.includes(id), locked });
          const place = (ids: string[], placed: boolean) => [...ids.filter((other) => other !== id), ...(placed ? [id] : [])];
          return { ...graph, following: place(graph.following, following), requested: place(graph.requested, next === "requested") };
        });
        const step = following ? 1 : -1;
        await patchQuery<ProfileStats>(cacheKey(diaryKeys.stats(id)), (stats) =>
          stats.visible && stats.is_following !== following
            ? { ...stats, is_following: following, followers: Math.max(0, stats.followers + step) }
            : stats,
        );
        if (before && (before === "following") !== following)
          await patchQuery<ProfileStats>(cacheKey(diaryKeys.stats(me)), (stats) =>
            stats.visible ? { ...stats, following: Math.max(0, stats.following + step) } : stats,
          );
        await patchQuery<PublicProfile | null>(cacheKey(diaryKeys.publicProfile(id)), (card) =>
          card?.profile_locked && !following ? { ...card, can_view: false } : card,
        );
        return before ?? next;
      };
      const closed = followState({ following: false, locked });
      const expected = !follow ? closed : locked ? "requested" : "following";
      const before = await apply(expected);
      let after: FollowState = expected;
      try {
        if (!isDemo) after = (await saveFollow(supabase, id, follow)) ?? closed;
      } catch (error) {
        await apply(before);
        report(error);
        return false;
      }
      if (after !== expected) await apply(after);
      if (!quiet || after === "requested")
        show({
          message: followResultLabel(before, after, person.name || "esta pessoa"),
          undo: () => void setFollow(person, !follow, { quiet: true }),
        });
      if (!isDemo) {
        invalidateStaleQueries("explore-friends");
        refreshStats(id);
        void refreshQuery(cacheKey(diaryKeys.publicProfile(id)), () => fetchPublicProfile(supabase, id));
      }
      return true;
    }

    async function addList(input: ListInput): Promise<GameList> {
      const now = new Date().toISOString();
      const list: GameList = isDemo
        ? { id: crypto.randomUUID(), owner_id: me, ...input, created_at: now, updated_at: now }
        : await createList(supabase, input);
      await patchLists((lists) => [{ ...list, item_count: 0, covers: [] }, ...lists]);
      setQueryData<ListDetail | null>(cacheKey(diaryKeys.list(list.id)), { list, owner: myCard, items: [] });
      refreshStats();
      return list;
    }

    async function editList(list: GameList, input: ListInput): Promise<void> {
      if (!isDemo) await updateList(supabase, list.id, input);
      await patchList(list.id, (detail) => ({ ...detail, list: { ...detail.list, ...input } }));
      await patchLists((lists) => lists.map((item) => (item.id === list.id ? { ...item, ...input } : item)));
      show({ message: "Lista atualizada" });
    }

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
      arrangeFavorites,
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

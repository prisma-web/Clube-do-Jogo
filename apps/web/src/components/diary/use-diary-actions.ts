"use client";

import { useMemo } from "react";
import { arrangeFavoriteEntries, favoriteChanges, followResultLabel, followState, listCoverSummary, profileLabels, listItemAddedLabel, listItemRemovedLabel, listLabels, renumberListEntries, sameListOrder, sortFavorites, withListEntry, withoutListEntry, type FollowState, type GameList, type ProfileStats } from "@clube-do-jogo/domain";
import { addFavorite, createLatestSave, removeFavorite, saveFavoriteArrangement, saveFollow, type FavoritePlace, type FollowGraph, type LatestSaveOutcome, queryKeys, queryInvalidations } from "@clube-do-jogo/data";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage } from "@/lib/diary";
import { createList, deleteList, deleteListItem, fetchFavorites, fetchListDetail, fetchLists, fetchProfileStats, fetchPublicProfile, insertListItem, reorderList, saveListItemNote, updateList, type DiaryGame, type FavoriteEntry, type ListDetail, type ListEntry, type ListInput, type ListSummary, type PublicProfile } from "@clube-do-jogo/data";
import { invalidateStaleQueries, setQueryData } from "@/hooks/use-stale-query";
import { patchQuery, refreshQuery, useDiary } from "./scope";
import { keepDemoFavorite } from "./use-favorite";

type Quiet = { quiet?: boolean };

const orderSaves = createLatestSave();

export function useDiaryActions() {
  const { supabase, userId, isDemo, cacheKey, me: myCard } = useDiary();
  const { show } = useToast();

  return useMemo(() => {
    const me = userId || "";
    const report = (error: unknown) => show({ message: diaryErrorMessage(error), tone: "error" });
    const refetchList = (listId: string) => {
      void refreshQuery(cacheKey(queryKeys.diary.list(listId)), () => fetchListDetail(supabase, listId));
      void refreshQuery(cacheKey(queryKeys.diary.lists(me)), () => fetchLists(supabase, me));
    };
    const refreshStats = (id = me) => {
      if (id === me) queryInvalidations.afterStatsChanged().forEach(invalidateStaleQueries);
      void refreshQuery(cacheKey(queryKeys.diary.stats(id)), () => fetchProfileStats(supabase, id));
    };
    const patchLists = (update: (lists: ListSummary[]) => ListSummary[]) =>
      patchQuery<ListSummary[]>(cacheKey(queryKeys.diary.lists(me)), update);
    const patchList = (listId: string, update: (detail: ListDetail) => ListDetail) =>
      patchQuery<ListDetail | null>(cacheKey(queryKeys.diary.list(listId)), (detail) => (detail ? update(detail) : detail));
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
            list.id === listId ? { ...list, ...listCoverSummary(items) } : list,
          ),
        );
    };

    async function arrangeFavorites(next: readonly FavoriteEntry[], previous: readonly FavoriteEntry[], { quiet }: Quiet = {}): Promise<boolean> {
      const key = cacheKey(queryKeys.diary.favorites(me));
      const changes = favoriteChanges(previous, next);
      const listed = new Set(next.map((entry) => entry.game.id));
      const gone = new Set(changes.removed);
      const mark = (id: string, favorite: boolean) => {
        setQueryData<boolean>(cacheKey(queryKeys.diary.favorite(id)), favorite);
        if (isDemo) keepDemoFavorite(id, favorite);
      };
      await patchQuery<FavoriteEntry[]>(key, (entries) =>
        sortFavorites([
          ...arrangeFavoriteEntries(next),
          ...entries.filter((entry) => !listed.has(entry.game.id) && !gone.has(entry.game.id)).map((entry) => ({ ...entry, position: null })),
        ]),
      );
      changes.added.forEach((id) => mark(id, true));
      changes.removed.forEach((id) => mark(id, false));
      try {
        if (!isDemo) await saveFavoriteArrangement(supabase, me, changes);
      } catch (error) {
        await patchQuery<FavoriteEntry[]>(key, () => [...previous]);
        void refreshQuery(key, () => fetchFavorites(supabase, me));
        changes.added.forEach((id) => mark(id, false));
        changes.removed.forEach((id) => mark(id, true));
        [...changes.added, ...changes.removed].forEach((id) => invalidateStaleQueries(queryKeys.diary.favorite(id)));
        report(error);
        return false;
      }
      if (!quiet)
        show({
          message: profileLabels.favoritesSaved,
          undo: () => void arrangeFavorites(previous, next, { quiet: true }),
        });
      return true;
    }

    async function setFavorite(
      game: DiaryGame,
      favorite: boolean,
      { quiet, restored }: Quiet & { restored?: FavoritePlace | null } = {},
    ): Promise<{ removed: FavoritePlace | null } | false> {
      const key = cacheKey(queryKeys.diary.favorites(me));
      const mark = (value: boolean) => setQueryData<boolean>(cacheKey(queryKeys.diary.favorite(game.id)), value);
      let removed: FavoriteEntry | undefined;
      let place: FavoritePlace | null = null;
      mark(favorite);
      if (isDemo) keepDemoFavorite(game.id, favorite);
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
        mark(!favorite);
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
        await patchQuery<FollowGraph>(cacheKey(queryKeys.diary.follows), (graph) => {
          before = followState({ following: graph.following.includes(id), requested: graph.requested.includes(id), locked });
          const place = (ids: string[], placed: boolean) => [...ids.filter((other) => other !== id), ...(placed ? [id] : [])];
          return { ...graph, following: place(graph.following, following), requested: place(graph.requested, next === "requested") };
        });
        const step = following ? 1 : -1;
        await patchQuery<ProfileStats>(cacheKey(queryKeys.diary.stats(id)), (stats) =>
          stats.visible && stats.is_following !== following
            ? { ...stats, is_following: following, followers: Math.max(0, stats.followers + step) }
            : stats,
        );
        if (before && (before === "following") !== following)
          await patchQuery<ProfileStats>(cacheKey(queryKeys.diary.stats(me)), (stats) =>
            stats.visible ? { ...stats, following: Math.max(0, stats.following + step) } : stats,
          );
        await patchQuery<PublicProfile | null>(cacheKey(queryKeys.diary.publicProfile(id)), (card) =>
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
        queryInvalidations.afterFollowChanged().forEach(invalidateStaleQueries);
        refreshStats(id);
        void refreshQuery(cacheKey(queryKeys.diary.publicProfile(id)), () => fetchPublicProfile(supabase, id));
      }
      return true;
    }

    async function addList(input: ListInput): Promise<GameList> {
      const now = new Date().toISOString();
      const list: GameList = isDemo
        ? { id: crypto.randomUUID(), owner_id: me, ...input, created_at: now, updated_at: now }
        : await createList(supabase, input);
      await patchLists((lists) => [{ ...list, item_count: 0, covers: [] }, ...lists]);
      setQueryData<ListDetail | null>(cacheKey(queryKeys.diary.list(list.id)), { list, owner: myCard, items: [] });
      refreshStats();
      return list;
    }

    async function editList(list: GameList, input: ListInput): Promise<void> {
      if (!isDemo) await updateList(supabase, list.id, input);
      await patchList(list.id, (detail) => ({ ...detail, list: { ...detail.list, ...input } }));
      await patchLists((lists) => lists.map((item) => (item.id === list.id ? { ...item, ...input } : item)));
      show({ message: listLabels.updated });
    }

    async function removeList(list: GameList): Promise<boolean> {
      try {
        if (!isDemo) await deleteList(supabase, list.id);
      } catch (error) {
        report(error);
        return false;
      }
      await patchLists((lists) => lists.filter((item) => item.id !== list.id));
      show({ message: listLabels.deleted });
      refreshStats();
      return true;
    }

    async function removeListItem(list: GameList, entry: ListEntry, { quiet }: Quiet = {}): Promise<boolean> {
      await patchListItems(list.id, (items) => withoutListEntry(items, entry.game.id));
      try {
        if (!isDemo) await deleteListItem(supabase, list.id, entry.game.id);
      } catch (error) {
        await patchListItems(list.id, (items) => [...items, entry].sort((a, b) => a.position - b.position));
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

    async function addListItem(
      list: GameList,
      game: DiaryGame,
      { quiet, position, note = null }: Quiet & { position?: number; note?: string | null } = {},
    ): Promise<boolean> {
      let entry: ListEntry | null = null;
      let duplicate = false;
      await patchListItems(list.id, (items) => {
        const added = withListEntry(items, { game, note }, position);
        entry = added.entry;
        duplicate = !added.entry;
        return added.items;
      });
      if (duplicate) {
        report({ code: "23505", message: "game_list_items" });
        return false;
      }
      try {
        const placed = isDemo || (await insertListItem(supabase, list.id, game.id, { ...(position ? { position } : {}), ...(note ? { note } : {}) }));
        if (!placed) refetchList(list.id);
      } catch (error) {
        await patchListItems(list.id, (items) => withoutListEntry(items, game.id));
        report(error);
        return false;
      }
      const added = entry as ListEntry | null;
      if (!quiet)
        show({
          message: listItemAddedLabel(list.title),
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
      if (sameListOrder(next, previous)) return false;
      await patchListItems(list.id, () => renumberListEntries(next));
      const order = next.map((item) => item.game.id);
      const outcome: LatestSaveOutcome = isDemo ? { status: "saved" } : await orderSaves(list.id, () => reorderList(supabase, list.id, order));
      if (outcome.status === "failed") {
        refetchList(list.id);
        report(outcome.error);
        return false;
      }
      if (outcome.status === "superseded") return true;
      if (!quiet)
        show({ message: listLabels.reordered, undo: () => void setListOrder(list, previous, renumberListEntries(next), { quiet: true }) });
      return true;
    }

    return {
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

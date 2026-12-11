import { useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { addFavorite, fetchIsFavorite, removeFavorite, saveFavoriteArrangement, type DiaryGame, type FavoriteEntry, type FavoritePlace } from '@clube-do-jogo/data';
import { arrangeFavoriteEntries, diaryErrorMessage, favoriteChanges, profileLabels, sortFavorites } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { patchQuery, writeQuery } from './query-cache';
import { account, useClientSession, type ClientSession } from './session';

const demoFavorites = new Map<string, FavoriteEntry>();

export function demoFavoriteEntries(): FavoriteEntry[] {
  return sortFavorites([...demoFavorites.values()]);
}

export type FavoriteGame = Pick<DiaryGame, 'id' | 'title'> & Partial<Omit<DiaryGame, 'id' | 'title'>>;

export function useFavorite(gameId: string) {
  const session = useClientSession();
  return useQuery<boolean, Error>({
    queryKey: keys.favorite(session, gameId),
    enabled: session.ready && (!!session.userId || session.isDemo) && !!gameId,
    queryFn: () => (session.isDemo ? Promise.resolve(demoFavorites.has(gameId)) : fetchIsFavorite(account(session), session.userId!, gameId)),
  });
}

export function favoriteActions(session: ClientSession, queryClient: QueryClient) {
  const listKey = keys.favorites(session);
  const mark = (id: string, favorite: boolean) => writeQuery<boolean>(queryClient, keys.favorite(session, id), favorite);
  const keepDemo = (entries: readonly FavoriteEntry[]) => {
    demoFavorites.clear();
    for (const entry of entries) demoFavorites.set(entry.game.id, entry);
  };
  const report = (error: unknown) => session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });

  async function setFavorite(game: FavoriteGame, favorite: boolean, { quiet, restored }: { quiet?: boolean; restored?: FavoritePlace | null } = {}): Promise<boolean> {
    let removed: FavoriteEntry | undefined = demoFavorites.get(game.id);
    let place: FavoritePlace | null = null;
    const shown: DiaryGame = { ...game, image_url: game.image_url ?? null };
    const listed = (entries: readonly FavoriteEntry[], on: boolean, entry?: FavoriteEntry) => {
      const rest = entries.filter((item) => item.game.id !== game.id);
      return on ? sortFavorites([...rest, entry ?? { position: null, created_at: new Date().toISOString(), ...restored, game: shown }]) : rest;
    };
    mark(game.id, favorite);
    patchQuery<FavoriteEntry[]>(queryClient, listKey, (entries) => {
      removed = entries.find((entry) => entry.game.id === game.id) ?? removed;
      return listed(entries, favorite, removed);
    });
    try {
      if (session.isDemo) {
        keepDemo(listed(demoFavoriteEntries(), favorite, removed));
        place = favorite ? null : (removed ?? null);
      } else if (favorite) await addFavorite(account(session), session.userId!, game.id, restored);
      else place = await removeFavorite(account(session), session.userId!, game.id);
    } catch (error) {
      mark(game.id, !favorite);
      patchQuery<FavoriteEntry[]>(queryClient, listKey, (entries) => listed(entries, !favorite, removed));
      report(error);
      return false;
    }
    if (!session.isDemo) void queryClient.invalidateQueries({ queryKey: [...keys.diary(session), 'favorites'] });
    if (!quiet)
      session.notify.show({
        message: favorite ? `Favorito: ${game.title}` : `Removido dos favoritos: ${game.title}`,
        undo: () => void setFavorite(game, !favorite, { quiet: true, restored: place }),
      });
    return true;
  }

  async function arrangeFavorites(next: readonly FavoriteEntry[], previous: readonly FavoriteEntry[], { quiet }: { quiet?: boolean } = {}): Promise<boolean> {
    const changes = favoriteChanges(previous, next);
    const listed = new Set(next.map((entry) => entry.game.id));
    const gone = new Set(changes.removed);
    const touched = [...changes.added, ...changes.removed];
    const arranged = (entries: readonly FavoriteEntry[]) =>
      sortFavorites([
        ...arrangeFavoriteEntries(next),
        ...entries.filter((entry) => !listed.has(entry.game.id) && !gone.has(entry.game.id)).map((entry) => ({ ...entry, position: null })),
      ]);
    patchQuery<FavoriteEntry[]>(queryClient, listKey, arranged);
    for (const id of changes.added) mark(id, true);
    for (const id of changes.removed) mark(id, false);
    try {
      if (session.isDemo) keepDemo(arranged(demoFavoriteEntries()));
      else await saveFavoriteArrangement(account(session), session.userId!, changes);
    } catch (error) {
      patchQuery<FavoriteEntry[]>(queryClient, listKey, () => [...previous]);
      void queryClient.invalidateQueries({ queryKey: listKey });
      for (const id of changes.added) mark(id, false);
      for (const id of changes.removed) mark(id, true);
      for (const id of touched) void queryClient.invalidateQueries({ queryKey: keys.favorite(session, id) });
      report(error);
      return false;
    }
    if (!session.isDemo) void queryClient.invalidateQueries({ queryKey: listKey, predicate: (query) => query.queryKey.length > listKey.length });
    if (!quiet)
      session.notify.show({
        message: profileLabels.favoritesSaved,
        undo: () => void arrangeFavorites(previous, next, { quiet: true }),
      });
    return true;
  }

  return { setFavorite, arrangeFavorites };
}

export function useFavoriteActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => favoriteActions(session, queryClient), [queryClient, session]);
}

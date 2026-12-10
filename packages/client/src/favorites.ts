import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addFavorite, fetchFavorites, fetchIsFavorite, removeFavorite, saveFavoriteArrangement, type FavoriteEntry, type FavoritePlace } from '@clube-do-jogo/data';
import { arrangeFavoriteEntries, diaryErrorMessage, profileLabels, sortFavorites } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession } from './session';

const demoFavorites = new Set<string>();

export function useFavorite(gameId: string) {
  const session = useClientSession();
  return useQuery<boolean, Error>({
    queryKey: keys.favorite(session, gameId),
    enabled: session.ready && (!!session.userId || session.isDemo) && !!gameId,
    queryFn: () => (session.isDemo ? Promise.resolve(demoFavorites.has(gameId)) : fetchIsFavorite(account(session), session.userId!, gameId)),
  });
}

export function useFavoriteActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    async function setFavorite(game: { id: string; title: string }, favorite: boolean, { quiet, restored }: { quiet?: boolean; restored?: FavoritePlace | null } = {}): Promise<boolean> {
      const mark = (value: boolean) => queryClient.setQueryData<boolean>(keys.favorite(session, game.id), value);
      let place: FavoritePlace | null = null;
      mark(favorite);
      try {
        if (session.isDemo) {
          if (favorite) demoFavorites.add(game.id);
          else demoFavorites.delete(game.id);
        } else if (favorite) await addFavorite(account(session), session.userId!, game.id, restored);
        else place = await removeFavorite(account(session), session.userId!, game.id);
      } catch (error) {
        mark(!favorite);
        session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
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
      const key = keys.favorites(session);
      const idsOf = (entries: readonly FavoriteEntry[]) => entries.map((entry) => entry.game.id);
      const known = new Set(idsOf(previous));
      const listed = new Set(idsOf(next));
      const added = next.filter((entry) => !known.has(entry.game.id));
      queryClient.setQueryData<FavoriteEntry[]>(key, (entries) =>
        sortFavorites([...arrangeFavoriteEntries(next), ...(entries ?? []).filter((entry) => !listed.has(entry.game.id)).map((entry) => ({ ...entry, position: null }))]),
      );
      for (const entry of added) queryClient.setQueryData<boolean>(keys.favorite(session, entry.game.id), true);
      try {
        if (session.isDemo) for (const entry of added) demoFavorites.add(entry.game.id);
        else
          await saveFavoriteArrangement(account(session), session.userId!, {
            added: idsOf(added),
            shown: idsOf(next.filter((entry) => !entry.hidden)),
            hidden: idsOf(next.filter((entry) => entry.hidden)),
          });
      } catch (error) {
        queryClient.setQueryData<FavoriteEntry[]>(key, [...previous]);
        if (!session.isDemo) void queryClient.fetchQuery({ queryKey: key, queryFn: () => fetchFavorites(account(session), session.userId!) }).catch(() => undefined);
        session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
        return false;
      }
      if (!session.isDemo) void queryClient.invalidateQueries({ queryKey: key, predicate: (query) => query.queryKey.length > key.length });
      if (!quiet)
        session.notify.show({
          message: profileLabels.favoritesSaved,
          undo: () =>
            void (async () => {
              if (!(await arrangeFavorites(previous, next, { quiet: true }))) return;
              for (const entry of added) await setFavorite(entry.game, false, { quiet: true });
            })(),
        });
      return true;
    }
    return { setFavorite, arrangeFavorites };
  }, [queryClient, session]);
}

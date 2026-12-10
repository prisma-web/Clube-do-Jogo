import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addFavorite, fetchIsFavorite, removeFavorite, type FavoritePlace } from '@clube-do-jogo/data';
import { diaryErrorMessage } from '@clube-do-jogo/domain';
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
    return { setFavorite };
  }, [queryClient, session]);
}

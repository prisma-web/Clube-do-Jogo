import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createCustomGame, deleteCustomGame, readCustomGameIds, updateCustomGame } from '@clube-do-jogo/data';
import { customGameLabels, UserFacingError, type CustomGameInput, type Game } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession } from './session';

export function useCustomGameIds() {
  const session = useClientSession();
  const clubId = session.dataClient.clubId;
  return useQuery<string[], Error>({
    queryKey: keys.customGameIds(session),
    enabled: session.ready && !session.isDemo && !!session.userId && !!clubId,
    queryFn: () => readCustomGameIds(account(session), clubId!),
  });
}

export function useCustomGameActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const guard = () => {
      if (session.isDemo) throw new UserFacingError(customGameLabels.demo);
    };
    const settle = (game: Game) => {
      queryClient.setQueryData<Game | null>(keys.game(session, game.id), (current) => (current ? { ...current, ...game } : game));
      void queryClient.invalidateQueries({ queryKey: ['club'] });
    };
    return {
      async create(clubId: string, input: CustomGameInput): Promise<Game> {
        guard();
        const saved = await createCustomGame(account(session), clubId, input);
        settle(saved);
        return saved;
      },
      async update(gameId: string, input: CustomGameInput): Promise<Game> {
        guard();
        const saved = await updateCustomGame(account(session), gameId, input);
        settle(saved);
        return saved;
      },
      async remove(gameId: string): Promise<void> {
        guard();
        await deleteCustomGame(account(session), gameId);
        queryClient.removeQueries({ queryKey: keys.game(session, gameId) });
        void queryClient.invalidateQueries({ queryKey: ['club'] });
      },
    };
  }, [queryClient, session]);
}

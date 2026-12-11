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
    const refreshClub = (clubId: string | null | undefined) => {
      const club = clubId || session.dataClient.clubId;
      if (!club) return;
      for (const part of ['custom-game-ids', 'ranking']) void queryClient.invalidateQueries({ queryKey: [...keys.clubData(session, club), part] });
    };
    const settle = (game: Game) => {
      queryClient.setQueryData<Game | null>(keys.game(session, game.id), (current) => (current ? { ...current, ...game } : game));
      refreshClub(game.custom_club_id);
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
        const clubId = queryClient.getQueryData<Game | null>(keys.game(session, gameId))?.custom_club_id;
        await deleteCustomGame(account(session), gameId);
        queryClient.removeQueries({ queryKey: keys.game(session, gameId) });
        refreshClub(clubId);
      },
    };
  }, [queryClient, session]);
}

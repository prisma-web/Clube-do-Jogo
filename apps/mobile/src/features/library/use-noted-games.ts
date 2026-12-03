import { useQuery } from '@tanstack/react-query';
import { readNotedGames, type DataSupabaseClient, type NotedGame } from '@clube-do-jogo/data';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from '@/state/app-provider';

export function useNotedGames() {
  const { ready, userId, isDemo, sessionEpoch } = useAppInternal();
  return useQuery<NotedGame[], Error>({
    queryKey: ['noted-games', sessionEpoch, userId],
    enabled: ready && Boolean(userId) && !isDemo,
    refetchOnMount: 'always',
    queryFn: async () => {
      const client = getMobileSupabaseClient();
      if (!client || !userId) throw new Error('Entre na sua conta para continuar.');
      return readNotedGames(client as DataSupabaseClient, userId);
    },
  });
}

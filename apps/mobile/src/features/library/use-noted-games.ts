import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { readNotedGames, type DataSupabaseClient, type NotedGame } from '@clube-do-jogo/data';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from '@/state/app-provider';

export function useNotedGames() {
  const { ready, userId, isDemo, sessionEpoch } = useAppInternal();
  const enabled = ready && Boolean(userId) && !isDemo;
  const query = useQuery<NotedGame[], Error>({
    queryKey: ['noted-games', sessionEpoch, userId],
    enabled,
    queryFn: async () => {
      const client = getMobileSupabaseClient();
      if (!client || !userId) throw new Error('Entre na sua conta para continuar.');
      return readNotedGames(client as DataSupabaseClient, userId);
    },
  });
  const { refetch } = query;
  useFocusEffect(useCallback(() => {
    if (enabled) void refetch({ cancelRefetch: false });
  }, [enabled, refetch]));
  return query;
}

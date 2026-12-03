import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchIsBlocked, fetchSharedClubs, reportMember, saveBlock } from '@clube-do-jogo/data';
import { getMobileSupabaseClient } from '@/platform';
import { useApp } from '@/state/app-provider';

function account() {
  const client = getMobileSupabaseClient();
  if (!client) throw new Error('Entre na sua conta para continuar.');
  return client;
}

function useSafetyScope(profileId: string) {
  const { ready, userId, isDemo } = useApp();
  return { userId, enabled: ready && !isDemo && Boolean(userId) && userId !== profileId };
}

export function useIsBlocked(profileId: string) {
  const { userId, enabled } = useSafetyScope(profileId);
  return useQuery({
    queryKey: ['diary', 'blocked', userId, profileId],
    enabled,
    queryFn: () => fetchIsBlocked(account(), userId!, profileId),
  });
}

export function useBlock(profileId: string) {
  const { userId } = useApp();
  const queryClient = useQueryClient();
  return useMutation<void, Error, boolean>({
    mutationFn: block => saveBlock(account(), userId!, profileId, block),
    onSettled: () => void queryClient.invalidateQueries(),
  });
}

export function useSharedClub(profileId: string) {
  const { clubId, clubs } = useApp();
  const { userId, enabled } = useSafetyScope(profileId);
  return useQuery({
    queryKey: ['diary', 'shared-club', userId, profileId, clubId, clubs.length],
    enabled,
    queryFn: async () => {
      const shared = await fetchSharedClubs(account(), profileId);
      return clubId && shared.includes(clubId) ? clubId : shared[0] ?? null;
    },
  });
}

export function useReport(profileId: string) {
  const { userId } = useApp();
  return useMutation<void, Error, { clubId: string; reason: string }>({
    mutationFn: ({ clubId, reason }) => reportMember(account(), { clubId, userId: userId!, profileId, reason }),
  });
}

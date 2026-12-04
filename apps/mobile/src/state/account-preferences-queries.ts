import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchAccountPreferences, saveAccountPreferences, type AccountPreferences, type AccountPreferencesChange } from '@clube-do-jogo/data';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';

function useAccount() {
  const { userId, isDemo, sessionEpoch } = useAppInternal();
  const signedIn = () => {
    const client = getMobileSupabaseClient();
    if (!client || !userId) throw new Error('Entre na sua conta para continuar.');
    return [client, userId] as const;
  };
  return { enabled: Boolean(userId) && !isDemo, signedIn, queryKey: ['account-preferences', sessionEpoch, userId] as const };
}

export function useAccountPreferences() {
  const { enabled, signedIn, queryKey } = useAccount();
  return useQuery<AccountPreferences, Error>({ queryKey, enabled, queryFn: () => fetchAccountPreferences(...signedIn()) });
}

export function useSaveAccountPreferences() {
  const queryClient = useQueryClient();
  const { signedIn, queryKey } = useAccount();
  return useMutation<void, Error, AccountPreferencesChange>({
    mutationFn: async change => saveAccountPreferences(...signedIn(), change),
    onSuccess: (_result, change) => {
      queryClient.setQueryData<AccountPreferences>(queryKey, current => current && { ...current, ...change });
      void queryClient.invalidateQueries({ queryKey: ['diary'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

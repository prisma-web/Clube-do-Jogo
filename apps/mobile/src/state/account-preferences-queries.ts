import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchLibraryVisibility, saveLibraryVisibility, type LibraryVisibility } from '@clube-do-jogo/data';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';

function useAccount() {
  const { userId, isDemo, sessionEpoch } = useAppInternal();
  const signedIn = () => {
    const client = getMobileSupabaseClient();
    if (!client || !userId) throw new Error('Entre na sua conta para continuar.');
    return [client, userId] as const;
  };
  return { enabled: Boolean(userId) && !isDemo, signedIn, queryKey: ['library-visibility', sessionEpoch, userId] as const };
}

export function useLibraryVisibility() {
  const { enabled, signedIn, queryKey } = useAccount();
  return useQuery<LibraryVisibility, Error>({ queryKey, enabled, queryFn: () => fetchLibraryVisibility(...signedIn()) });
}

export function useSetLibraryVisibility() {
  const queryClient = useQueryClient();
  const { signedIn, queryKey } = useAccount();
  return useMutation<void, Error, LibraryVisibility>({
    mutationFn: async value => saveLibraryVisibility(...signedIn(), value),
    onSuccess: (_result, value) => queryClient.setQueryData(queryKey, value),
  });
}

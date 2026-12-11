import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession } from '@clube-do-jogo/client';
import { go } from '@/lib/nav';

export const quickVotingPath = (slug: string) => `/c/${slug}/votacao-rapida`;

export function useQuickVotingLauncher(slug: string | null, month: string) {
  const session = useClientSession();
  const queryClient = useQueryClient();

  function open(stillWanted: () => boolean = () => true): boolean {
    if (!slug || !stillWanted()) return false;
    go(quickVotingPath(slug));
    void queryClient.refetchQueries({ queryKey: keys.ranking(session, month, false), exact: true }, { cancelRefetch: false });
    return true;
  }

  return { open };
}

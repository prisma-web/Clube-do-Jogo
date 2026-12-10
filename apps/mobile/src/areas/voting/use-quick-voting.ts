import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, voteLedger } from '@clube-do-jogo/client';
import { QUICK_DECK_PRELOAD, quickDeckCards, quickDeckEntranceArt, voteBallot, shiftMonth, type RankingItem } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { cardCover, deckPreparing, measureCover, preloadDeckChrome, useDeckPreparing } from './quick-voting';

export const quickVotingPath = (slug: string) => `/c/${slug}/votacao-rapida`;

const timeout = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useQuickVotingLauncher(slug: string | null, month: string) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const preparing = useDeckPreparing();

  async function open(stillWanted: () => boolean = () => true): Promise<boolean> {
    if (!slug || deckPreparing.get()) return false;
    deckPreparing.set(true);
    try {
      const key = keys.ranking(session, month, false);
      await queryClient.refetchQueries({ queryKey: key, exact: true });
      const ranking = queryClient.getQueryData<RankingItem[]>(key) ?? [];
      const ballot = voteBallot(session.dataClient.clubId, session.userId, shiftMonth(month, 1));
      const cards = quickDeckCards(ranking, voteLedger.get(ballot));
      const art = Promise.all([preloadDeckChrome(), ...quickDeckEntranceArt(cards).map((item) => measureCover(cardCover(item)))]);
      await Promise.race([art, timeout(QUICK_DECK_PRELOAD.artWaitMs)]);
      if (!stillWanted()) return false;
      go(quickVotingPath(slug));
      return true;
    } finally {
      deckPreparing.set(false);
    }
  }

  return { preparing, open };
}

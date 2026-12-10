import { useQuery } from '@tanstack/react-query';
import { fetchCyclePeriods } from '@clube-do-jogo/data';
import type { NoteCyclePeriod } from '@clube-do-jogo/domain';
import { useAppInternal } from '@/boot/app-provider';
import { getMobileClubSupabaseClient } from '@/platform';

const NONE: NoteCyclePeriod[] = [];

export function useCyclePeriods(gameId: string): NoteCyclePeriod[] {
  const { clubs, isDemo, userId, sessionEpoch, ready } = useAppInternal();
  const clubIds = clubs.map((club) => club.id).sort().join(',');
  const query = useQuery<NoteCyclePeriod[], Error>({
    queryKey: ['notes-cycle-periods', sessionEpoch, userId, isDemo, gameId, clubIds],
    enabled: ready && !isDemo && clubs.length > 0 && !!gameId,
    staleTime: 5 * 60_000,
    queryFn: () => fetchCyclePeriods(clubs, (clubId) => getMobileClubSupabaseClient(clubId), gameId),
  });
  return query.data ?? NONE;
}

import { useMemo } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ClubBadgesByMember } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';

export function clubBadgesQueryKey(sessionEpoch: number, clubId: string | null, isDemo: boolean) {
  return ['club-badges', sessionEpoch, clubId, isDemo] as const;
}

export function useClubBadges(): UseQueryResult<ClubBadgesByMember, Error> {
  const { ready, userId, clubId, isDemo, sessionEpoch, isSessionCurrent, dataClient } = useAppInternal();
  const key = useMemo(() => clubBadgesQueryKey(sessionEpoch, clubId, isDemo), [clubId, isDemo, sessionEpoch]);
  return useQuery<ClubBadgesByMember, Error>({
    queryKey: key,
    enabled: ready && Boolean(userId) && (isDemo || Boolean(clubId)),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const epoch = sessionEpoch;
      const badges = await dataClient.readClubBadges({ isDemo });
      if (!isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      return badges;
    },
  });
}

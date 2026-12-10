import { useQuery } from '@tanstack/react-query';
import type { CycleState } from '@clube-do-jogo/data';
import type { ClubBadgesByMember } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';

export function useClubCycles(clubId: string | null) {
  const session = useClientSession();
  return useQuery<CycleState, Error>({
    queryKey: keys.clubCycles(session, clubId ?? ''),
    enabled: session.ready && (session.isDemo || !!clubId),
    queryFn: () => session.dataClient.readCycles(session.isDemo),
    staleTime: 60_000,
  });
}

export function useClubBadges(clubId: string | null) {
  const session = useClientSession();
  return useQuery<ClubBadgesByMember, Error>({
    queryKey: keys.clubBadges(session, clubId ?? ''),
    enabled: session.ready && (session.isDemo || (!!clubId && !!session.userId)),
    queryFn: () => session.dataClient.readClubBadges({ isDemo: session.isDemo }),
    staleTime: 300_000,
  });
}

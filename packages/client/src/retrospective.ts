import { useQuery } from '@tanstack/react-query';
import type { RetrospectiveYearData } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';

export function useRetrospectiveYear(year: number, enabled = true) {
  const session = useClientSession();
  const clubId = session.dataClient.clubId;
  return useQuery<RetrospectiveYearData, Error>({
    queryKey: keys.retrospectiveYear(session, clubId ?? '', year),
    enabled: enabled && session.ready && Boolean(session.userId) && (session.isDemo || Boolean(clubId)),
    queryFn: () => session.dataClient.retrospective.readYear({ userId: session.userId, year, isDemo: session.isDemo }),
    staleTime: 120_000,
  });
}

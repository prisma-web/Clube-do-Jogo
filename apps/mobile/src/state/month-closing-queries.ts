import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ClubCycle, MonthClosing } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';

function requireUser(userId: string | null): string {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}

export function useClubCycles(): UseQueryResult<ClubCycle[], Error> {
  const { ready, userId, isDemo, sessionEpoch, dataClient, months } = useAppInternal();
  return useQuery<ClubCycle[], Error>({
    queryKey: ['club-cycles', sessionEpoch, userId, isDemo, months.join(',')],
    enabled: ready && Boolean(userId),
    staleTime: 60_000,
    queryFn: async () => (await dataClient.readCycles(isDemo)).cycles,
  });
}

export function useMonthClosing(month: string | null): UseQueryResult<MonthClosing | null, Error> {
  const { ready, userId, isDemo, sessionEpoch, dataClient } = useAppInternal();
  return useQuery<MonthClosing | null, Error>({
    queryKey: ['month-closing', sessionEpoch, userId, isDemo, month],
    enabled: ready && Boolean(userId) && Boolean(month),
    staleTime: 60_000,
    queryFn: () => dataClient.readMonthClosing({ userId: requireUser(userId), isDemo, month: month! }),
  });
}

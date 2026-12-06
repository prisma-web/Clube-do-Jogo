import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { MonthClosing } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';

function requireUser(userId: string | null): string {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}

export function useMonthClosing(month: string | null): UseQueryResult<MonthClosing | null, Error> {
  const { ready, userId, clubId, isDemo, sessionEpoch, dataClient } = useAppInternal();
  return useQuery<MonthClosing | null, Error>({
    queryKey: ['month-closing', sessionEpoch, userId, clubId, isDemo, month],
    enabled: ready && Boolean(userId) && (isDemo || Boolean(clubId)) && Boolean(month),
    staleTime: 60_000,
    queryFn: () => dataClient.readMonthClosing({ userId: requireUser(userId), isDemo, month: month! }),
  });
}

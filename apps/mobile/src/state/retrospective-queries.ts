import { useMemo } from 'react';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { RetrospectiveYearData } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';

function requireUser(userId: string | null): string {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}

function staleSessionError() {
  return new Error('Sua sessão mudou. Tente novamente.');
}

export function retrospectiveYearQueryKey(sessionEpoch: number, userId: string | null, year: number, isDemo: boolean) {
  return ['retrospective-year', sessionEpoch, userId, year, isDemo] as const;
}

export function retrospectiveYearsQueryKey(sessionEpoch: number, userId: string | null, isDemo: boolean) {
  return ['retrospective-years', sessionEpoch, userId, isDemo] as const;
}

export function useRetrospectiveYear(year: number): UseQueryResult<RetrospectiveYearData, Error> {
  const { ready, userId, isDemo, sessionEpoch, isSessionCurrent, dataClient } = useAppInternal();
  const key = useMemo(() => retrospectiveYearQueryKey(sessionEpoch, userId, year, isDemo), [isDemo, sessionEpoch, userId, year]);
  return useQuery<RetrospectiveYearData, Error>({
    queryKey: key,
    enabled: ready && Boolean(userId) && Number.isInteger(year),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const epoch = sessionEpoch;
      if (!isSessionCurrent(epoch)) throw staleSessionError();
      const data = await dataClient.retrospective.readYear({ userId: requireUser(userId), year, isDemo });
      if (!isSessionCurrent(epoch)) throw staleSessionError();
      return data;
    },
  });
}

export function useRetrospectiveYears(): UseQueryResult<number[], Error> {
  const { ready, userId, isDemo, sessionEpoch, isSessionCurrent, dataClient } = useAppInternal();
  const key = useMemo(() => retrospectiveYearsQueryKey(sessionEpoch, userId, isDemo), [isDemo, sessionEpoch, userId]);
  return useQuery<number[], Error>({
    queryKey: key,
    enabled: ready && Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const epoch = sessionEpoch;
      if (!isSessionCurrent(epoch)) throw staleSessionError();
      const years = await dataClient.retrospective.readAvailableYears({ isDemo });
      if (!isSessionCurrent(epoch)) throw staleSessionError();
      return years;
    },
  });
}

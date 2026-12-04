import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { Alert } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchRatingScale, saveRatingScale } from '@clube-do-jogo/data';
import { DEFAULT_RATING_SCALE, type RatingScale } from '@clube-do-jogo/domain';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from '@/state/app-provider';
import { usePersistentState } from './use-persistent-state';

type RatingScaleValue = readonly [RatingScale, (scale: RatingScale) => void];

const RatingScaleContext = createContext<RatingScaleValue>([DEFAULT_RATING_SCALE, () => undefined]);
const STORAGE_KEY = '@clube-do-jogo/mobile/rating-scale';
const STORAGE_OPTIONS = { parse: (value: string): RatingScale => (value === '10' ? 10 : DEFAULT_RATING_SCALE) };

function account() {
  const client = getMobileSupabaseClient();
  if (!client) throw new Error('Entre na sua conta para continuar.');
  return client;
}

export function RatingScaleProvider({ children }: { children: ReactNode }) {
  const { ready, userId, isDemo, sessionEpoch, queryClient } = useAppInternal();
  const [remembered, remember] = usePersistentState<RatingScale>(STORAGE_KEY, DEFAULT_RATING_SCALE, STORAGE_OPTIONS);
  const queryKey = useMemo(() => ['rating-scale', sessionEpoch, userId] as const, [sessionEpoch, userId]);
  const { data: saved } = useQuery<RatingScale, Error>({
    queryKey,
    enabled: ready && Boolean(userId) && !isDemo,
    queryFn: () => fetchRatingScale(account(), userId!),
  });
  const scale = saved ?? remembered;

  useEffect(() => {
    if (saved && saved !== remembered) remember(saved);
  }, [remember, remembered, saved]);

  const choose = useCallback((next: RatingScale) => {
    if (!userId || next === scale) return;
    if (isDemo) {
      remember(next);
      return;
    }
    void queryClient.cancelQueries({ queryKey }).then(() => queryClient.setQueryData(queryKey, next));
    Promise.resolve().then(() => saveRatingScale(account(), userId, next)).catch(() => {
      queryClient.setQueryData(queryKey, scale);
      Alert.alert('Não foi possível salvar', 'Confira sua conexão e tente de novo.');
    });
  }, [isDemo, queryClient, queryKey, remember, scale, userId]);

  const value = useMemo<RatingScaleValue>(() => [scale, choose], [choose, scale]);
  return <RatingScaleContext.Provider value={value}>{children}</RatingScaleContext.Provider>;
}

export function useRatingScale(): RatingScaleValue {
  return useContext(RatingScaleContext);
}

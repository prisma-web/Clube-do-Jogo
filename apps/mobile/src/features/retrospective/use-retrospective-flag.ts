import { useCallback, useEffect, useState } from 'react';
import { resolvePersistentStateKey } from '@/hooks/use-persistent-state';
import { nativeStorage } from '@/platform/storage';
import { useApp } from '@/state/app-provider';
import { readRetrospectiveFlag, retrospectiveFlagKey, writeRetrospectiveFlag, type RetrospectiveFlag } from './retrospective-flags';

export function useRetrospectiveFlag(flag: RetrospectiveFlag, year: number): [set: boolean | null, mark: () => void] {
  const { userId, isDemo } = useApp();
  const key = resolvePersistentStateKey(retrospectiveFlagKey(flag, year), true, userId, isDemo, 0);
  const [state, setState] = useState<{ key: string; value: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    void readRetrospectiveFlag(nativeStorage, key).then(value => {
      if (active) setState({ key, value });
    });
    return () => {
      active = false;
    };
  }, [key]);

  const mark = useCallback(() => {
    setState({ key, value: true });
    void writeRetrospectiveFlag(nativeStorage, key);
  }, [key]);

  return [state?.key === key ? state.value : null, mark];
}

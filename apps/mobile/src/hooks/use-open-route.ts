import { useCallback, useLayoutEffect, useRef } from 'react';
import { useRouter, useSegments, type Href } from 'expo-router';
import { isMainTabRoute } from '@/lib/main-tabs';
import type { PushNavIntent } from '@/lib/nav-intent';

export function useOpenRoute(): (intent: PushNavIntent) => void {
  const router = useRouter();
  const segments: readonly string[] = useSegments();
  const onMainScreen = useRef(false);
  const main = segments.includes('(tabs)');
  useLayoutEffect(() => {
    onMainScreen.current = main;
  }, [main]);
  return useCallback(intent => {
    if (!isMainTabRoute(intent.pathname)) router.push(intent as Href);
    else if (onMainScreen.current) router.navigate(intent as Href);
    else router.dismissTo(intent as Href);
  }, [router]);
}

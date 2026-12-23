import { useEffect } from 'react';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { returnPath } from '@/areas/auth/links';
import { useApp } from '@/boot/app-provider';
import { sessionGate } from '@/boot/session-gate';
import { SPLASH_DEADLINE_MS } from '@/boot/session-restore';
import { go } from '@/lib/nav';
import { SessionRetry } from './SessionRetry';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function AuthGate() {
  const { ready, userId, isDemo, mfaChallenge, sessionUnavailable } = useApp();
  const path = usePathname();
  const { next } = useGlobalSearchParams<{ next?: string }>();
  const home = isDemo ? '/inicio' : returnPath(next);
  const gate = sessionGate({ path, ready, signedIn: !!userId || isDemo, mfaPending: !!mfaChallenge, sessionUnavailable, dev: __DEV__ });
  useEffect(() => {
    const deadline = setTimeout(() => void SplashScreen.hideAsync().catch(() => undefined), SPLASH_DEADLINE_MS);
    return () => clearTimeout(deadline);
  }, []);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  useEffect(() => {
    if (gate === 'verify') router.replace('/verificar' as Href);
    else if (gate === 'login') router.replace(`/entrar?next=${encodeURIComponent(path)}` as Href);
    else if (gate === 'home') go(home, { replace: true });
  }, [gate, home, path]);
  return gate === 'retry' ? <SessionRetry /> : null;
}

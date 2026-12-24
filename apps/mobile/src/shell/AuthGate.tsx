import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { returnPath } from '@/areas/auth/links';
import { useApp } from '@/boot/app-provider';
import { sessionGate } from '@/boot/session-gate';
import { SPLASH_DEADLINE_MS } from '@/boot/session-restore';
import { go } from '@/lib/nav';
import { SessionNotice, SessionRetry } from './SessionRetry';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function useSessionGate() {
  const { ready, userId, isDemo, mfaChallenge, sessionUnavailable } = useApp();
  const path = usePathname();
  return sessionGate({ path, ready, signedIn: !!userId || isDemo, mfaPending: !!mfaChallenge, sessionUnavailable, dev: __DEV__ });
}

export function BehindSessionRetry({ children }: { children: ReactNode }) {
  const covered = useSessionGate() === 'retry';
  return (
    <View collapsable={false} style={styles.fill} accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
      {children}
    </View>
  );
}

export function AuthGate() {
  const { ready, userId, isDemo, sessionUnavailable } = useApp();
  const path = usePathname();
  const { next } = useGlobalSearchParams<{ next?: string }>();
  const home = isDemo ? '/inicio' : returnPath(next);
  const gate = useSessionGate();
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
  if (gate === 'retry') return <SessionRetry />;
  return sessionUnavailable && userId ? <SessionNotice /> : null;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

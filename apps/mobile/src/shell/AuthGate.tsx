import { useEffect } from 'react';
import { router, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useApp } from '@/boot/app-provider';
import { SPLASH_DEADLINE_MS } from '@/boot/session-restore';

const PUBLIC = [/^\/entrar$/, /^\/recuperar-senha$/, /^\/verificar$/, /^\/auth\//, /^\/jogos\/[^/]+$/, /^\/perfil\/[^/]+/, /^\/legal\//, /^\/suporte$/, /^\/convite\//, ...(__DEV__ ? [/^\/dev\//] : [])];

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function AuthGate() {
  const { ready, userId, isDemo, mfaChallenge } = useApp();
  const path = usePathname();
  const signedIn = !!userId || isDemo;
  useEffect(() => {
    const deadline = setTimeout(() => void SplashScreen.hideAsync().catch(() => undefined), SPLASH_DEADLINE_MS);
    return () => clearTimeout(deadline);
  }, []);
  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync().catch(() => undefined);
    if (mfaChallenge && path !== '/verificar') router.replace('/verificar' as Href);
    else if (!signedIn && !PUBLIC.some((p) => p.test(path))) router.replace(`/entrar?next=${encodeURIComponent(path)}` as Href);
    else if (signedIn && path === '/entrar') router.replace('/inicio');
  }, [ready, signedIn, mfaChallenge, path]);
  return null;
}

import { usePathname, useSegments } from 'expo-router';
import { isMainScreen, sectionOf, showsPhoneTabBar, type AppSection } from '@clube-do-jogo/domain';
import { CURRENT_CLUB_PATH } from '@/lib/nav-intent';

const webPath = (path: string) => (path === CURRENT_CLUB_PATH ? '/c/_' : path);

export function useOnTabs(): boolean {
  return (useSegments() as string[])[0] === '(tabs)';
}

export function useBarVisible(): boolean {
  return showsPhoneTabBar(webPath(usePathname()));
}

export function sectionOfPath(path: string): AppSection | null {
  return sectionOf(webPath(path));
}

export function isMainPath(path: string): boolean {
  return isMainScreen(webPath(path));
}

export const IMMERSIVE: ReadonlySet<string> = new Set(['/goty-2026']);

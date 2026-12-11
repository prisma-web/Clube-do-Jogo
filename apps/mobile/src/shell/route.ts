import { usePathname } from 'expo-router';
import { isMainScreen, showsPhoneTabBar } from '@clube-do-jogo/domain';
import { webPath } from './sections';

export function useBarVisible(): boolean {
  return showsPhoneTabBar(webPath(usePathname()));
}

export function isMainPath(path: string): boolean {
  return isMainScreen(webPath(path));
}

export const IMMERSIVE: ReadonlySet<string> = new Set(['/goty-2026']);

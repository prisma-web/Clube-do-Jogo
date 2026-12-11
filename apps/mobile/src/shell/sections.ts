import { sectionOf, type AppSection } from '@clube-do-jogo/domain';
import { CURRENT_CLUB_PATH } from '@/lib/nav-intent';

export const webPath = (path: string) => (path === CURRENT_CLUB_PATH ? '/c/_' : path);

export function sectionOfPath(path: string): AppSection | null {
  return sectionOf(webPath(path));
}

export function sectionOfRoute(name: string): AppSection | null {
  return sectionOfPath(`/${name}`.replace(/\/index$/, ''));
}

import { router, type Href } from 'expo-router';
import { markNav } from '@/boot/nav-perf';
import { appPath, HOME_PATH, isTabPath, withClub } from './nav-intent';

let currentClubSlug: string | null = null;

export function setCurrentClubSlug(slug: string | null) {
  currentClubSlug = slug;
}

export function resolvePath(path: string): string {
  const to = withClub(appPath(path) ?? HOME_PATH, currentClubSlug);
  const club = currentClubSlug && to.match(/^\/c\/([^/?]+)(\?.*)?$/);
  return club && club[1] === currentClubSlug ? `/clube${club[2] ?? ''}` : to;
}

export function go(path: string, options: { replace?: boolean } = {}) {
  const to = resolvePath(path);
  markNav(to);
  if (options.replace) return router.replace(to as Href);
  if (isTabPath(to)) return router.dismissTo(to as Href);
  router.push(to as Href);
}

export function goBack(fallback = HOME_PATH) {
  markNav('back');
  if (router.canGoBack()) router.back();
  else router.replace(fallback as Href);
}

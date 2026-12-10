import { isTabPath } from '@/lib/nav-intent';

export const TAB_ROUTES = ['inicio', 'clube', 'jogos', 'biblioteca'] as const;
export type TabRoute = (typeof TAB_ROUTES)[number];

export const TAB_HREFS: Record<TabRoute, string> = {
  inicio: '/inicio',
  clube: '/clube',
  jogos: '/jogos',
  biblioteca: '/biblioteca',
};

export function tabOfPath(path: string): TabRoute | null {
  const bare = path.split('?')[0];
  return TAB_ROUTES.find((tab) => TAB_HREFS[tab] === bare) ?? null;
}

export function slidesBetween(from: string, to: string): boolean {
  return isTabPath(from) && isTabPath(to);
}

export function nextTabToWarm(current: TabRoute, mounted: ReadonlySet<string>): TabRoute | null {
  const at = TAB_ROUTES.indexOf(current);
  const byDistance = [...TAB_ROUTES].sort((a, b) => Math.abs(TAB_ROUTES.indexOf(a) - at) - Math.abs(TAB_ROUTES.indexOf(b) - at));
  return byDistance.find((tab) => !mounted.has(tab)) ?? null;
}

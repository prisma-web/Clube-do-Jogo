export const TAB_ROUTES = ['inicio', 'clube', 'jogos', 'biblioteca'] as const;
export type TabRoute = (typeof TAB_ROUTES)[number];

export const TAB_BACK_BEHAVIOR = 'initialRoute';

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
  const start = tabOfPath(from);
  const end = tabOfPath(to);
  if (!start || !end) return false;
  return Math.abs(TAB_ROUTES.indexOf(start) - TAB_ROUTES.indexOf(end)) <= 1;
}

export function nextTabToWarm(current: TabRoute, mounted: ReadonlySet<string>): TabRoute | null {
  const at = TAB_ROUTES.indexOf(current);
  const neighbours = [TAB_ROUTES[at + 1], TAB_ROUTES[at - 1]].filter((tab): tab is TabRoute => tab !== undefined);
  return neighbours.find((tab) => !mounted.has(tab)) ?? null;
}

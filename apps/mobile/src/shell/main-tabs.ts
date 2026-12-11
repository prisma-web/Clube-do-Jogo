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

export function isTabRoute(name: string): name is TabRoute {
  return TAB_ROUTES.some((tab) => tab === name);
}

const retapHandlers = new Map<TabRoute, Set<() => void>>();

export function onTabRetap(tab: TabRoute, handler: () => void): () => void {
  const handlers = retapHandlers.get(tab) ?? new Set();
  retapHandlers.set(tab, handlers);
  handlers.add(handler);
  return () => void handlers.delete(handler);
}

export function retapTab(tab: TabRoute): boolean {
  const handlers = retapHandlers.get(tab);
  if (!handlers?.size) return false;
  for (const handler of handlers) handler();
  return true;
}

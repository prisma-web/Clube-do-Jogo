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

export const TABS_ROUTE = '(tabs)';

export interface TabNavState {
  key: string;
  type: string;
  index: number;
  routeNames?: readonly string[];
  routes: readonly { name: string; params?: object; state?: Partial<TabNavState> }[];
}

export function tabOnScreen(root: TabNavState): TabRoute | null {
  const top = root.routes[root.index];
  if (top?.name !== TABS_ROUTE) return null;
  const tabs = top.state;
  if (!tabs?.routes?.length) return TAB_ROUTES[0];
  const name = tabs.routes[tabs.index ?? 0]?.name;
  return name && isTabRoute(name) ? name : null;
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

type RouteParams = Readonly<Record<string, string | string[] | undefined>>;

function queryOf(params: RouteParams): string {
  return Object.entries(params)
    .flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).filter((item): item is string => !!item).map((item) => `${encodeURIComponent(key)}=${encodeURIComponent(item)}`))
    .join('&');
}

export function createTabReturns() {
  const queries = new Map<TabRoute, string>();
  return {
    visit(path: string, params: RouteParams) {
      const tab = tabOfPath(path);
      if (tab) queries.set(tab, queryOf(params));
    },
    href(tab: TabRoute): string {
      const query = queries.get(tab);
      return query ? `${TAB_HREFS[tab]}?${query}` : TAB_HREFS[tab];
    },
    clear: () => queries.clear(),
  };
}

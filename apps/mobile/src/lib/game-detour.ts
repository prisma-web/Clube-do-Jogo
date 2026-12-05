export type RouteTree = {
  readonly key?: string;
  readonly state?: NavigationTree;
};

export type NavigationTree = { readonly index?: number; readonly routes: readonly RouteTree[] };

export type DetourStatus = 'away' | 'back' | 'gone';

export function focusedRouteKey(tree: NavigationTree | undefined): string | undefined {
  const route = tree?.routes[tree.index ?? tree.routes.length - 1];
  return route?.state ? focusedRouteKey(route.state) : route?.key;
}

export function routeKeyPresent(tree: NavigationTree | undefined, key: string): boolean {
  return Boolean(tree?.routes.some(route => route.key === key || routeKeyPresent(route.state, key)));
}

export function detourStatus(origin: string, tree: NavigationTree | undefined): DetourStatus {
  if (focusedRouteKey(tree) === origin) return 'back';
  return routeKeyPresent(tree, origin) ? 'away' : 'gone';
}

export function isGamePath(pathname: string, gameId: string): boolean {
  return pathname === `/jogos/${gameId}` || pathname === `/jogos/${encodeURIComponent(gameId)}`;
}

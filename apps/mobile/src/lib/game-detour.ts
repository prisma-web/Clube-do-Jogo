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

export type Detour = { readonly origin: string; readonly target?: string };

export function followDetour(detour: Detour, tree: NavigationTree | undefined): { status: DetourStatus; detour: Detour } {
  const focused = focusedRouteKey(tree);
  if (focused === detour.origin) return { status: 'back', detour };
  const target = detour.target ?? focused;
  const away = routeKeyPresent(tree, detour.origin) && target !== undefined && routeKeyPresent(tree, target);
  return { status: away ? 'away' : 'gone', detour: { origin: detour.origin, target } };
}

export function isGamePath(pathname: string, gameId: string): boolean {
  return pathname === `/jogos/${gameId}` || pathname === `/jogos/${encodeURIComponent(gameId)}`;
}

type NavigatorState = { type?: string; index?: number; routes: ReadonlyArray<{ key: string }> };

export function leftTabSection(state: NavigatorState | undefined, routeKey: string): boolean {
  if (state?.type !== 'tab' || state.index === undefined) return false;
  return state.routes[state.index]?.key !== routeKey;
}

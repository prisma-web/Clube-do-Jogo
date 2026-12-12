import { use, useLayoutEffect } from 'react';
import { router, type Href } from 'expo-router';
import { NavigationContainerRefContext, useLinkBuilder } from 'expo-router/react-navigation';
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

interface Action {
  type: string;
  payload?: object;
  target?: string;
}

interface NavState {
  key: string;
  type: string;
  index: number;
  routes: readonly { name: string; state?: Partial<NavState> }[];
}

interface Direct {
  dispatch: (action: Action) => void;
  getRootState: () => NavState | undefined;
  build: (href: string) => Action;
}

const TABS = '(tabs)';
let direct: Direct | null = null;

export function NavBridge() {
  const navigation = use(NavigationContainerRefContext);
  const { buildAction } = useLinkBuilder();
  useLayoutEffect(() => {
    if (!navigation) return undefined;
    direct = { dispatch: (action) => navigation.dispatch(action), getRootState: () => navigation.getRootState() as NavState | undefined, build: buildAction };
    return () => {
      direct = null;
    };
  }, [navigation, buildAction]);
  return null;
}

function tabsOf(root: NavState): NavState | null {
  const tabs = root.routes[0];
  const state = tabs?.name === TABS ? tabs.state : undefined;
  return state?.key && state.type === 'tab' ? (state as NavState) : null;
}

function jumpTo(to: string): boolean {
  const root = direct?.getRootState();
  const tabs = root && tabsOf(root);
  const name = to.slice(1);
  if (!direct || !root || !tabs || !tabs.routes.some((route) => route.name === name)) return false;
  if (root.routes.length > 1) direct.dispatch({ type: 'POP_TO_TOP', target: root.key });
  direct.dispatch({ type: 'JUMP_TO', payload: { name }, target: tabs.key });
  return true;
}

function pushDirect(to: string): boolean {
  const root = direct?.getRootState();
  if (!direct || !root || root.type !== 'stack') return false;
  const action = direct.build(to);
  if (action.type !== 'NAVIGATE' || !action.payload) return false;
  const { name, params, state, pop } = action.payload as { name?: string; params?: object; state?: object; pop?: boolean };
  if (!name || name === TABS || state || pop) return false;
  direct.dispatch({ type: 'PUSH', payload: params ? { name, params } : { name }, target: root.key });
  return true;
}

function attempt(run: () => boolean): boolean {
  try {
    return run();
  } catch {
    return false;
  }
}

export function go(path: string, options: { replace?: boolean } = {}) {
  const to = resolvePath(path);
  markNav(to);
  if (options.replace) return router.replace(to as Href);
  if (isTabPath(to)) {
    if (to.includes('?') || !attempt(() => jumpTo(to))) router.dismissTo(to as Href);
    return;
  }
  if (!attempt(() => pushDirect(to))) router.push(to as Href);
}

export function goTab(path: string, fallback: string) {
  const to = resolvePath(path).split('?')[0];
  if (!isTabPath(to)) return go(fallback);
  markNav(to);
  if (!attempt(() => jumpTo(to))) router.dismissTo(resolvePath(fallback) as Href);
}

export function goBack(fallback = HOME_PATH) {
  markNav('back');
  if (router.canGoBack()) router.back();
  else router.replace(fallback as Href);
}

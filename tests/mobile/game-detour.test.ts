import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialState } from 'expo-router/build/react-navigation/core/createInitialState.js';
import { StackActions, StackRouter, TabActions, TabRouter, isActionHandled, type NavigationAction, type NavigationState, type Router, type RouterConfigOptions } from 'expo-router/build/react-navigation/routers/index.js';
import { followDetour, focusedRouteKey, isGamePath, routeKeyPresent, type Detour, type DetourStatus, type NavigationTree } from '../../apps/mobile/src/lib/game-detour';

const stackNames = ['(tabs)', 'jogos/[id]', 'perfil/[id]'];
const tabNames = ['inicio', 'clube', 'biblioteca'];
const stack = StackRouter({});
const tabs = TabRouter({});
const stackOptions = { routeNames: stackNames, routeGetIdList: {} };
const tabOptions = { routeNames: tabNames, routeGetIdList: {} };

function act<State extends NavigationState>(router: Router<State, NavigationAction>, state: State, action: NavigationAction, options: RouterConfigOptions): State {
  const result = router.getStateForAction(state, action, options);
  assert.ok(isActionHandled(result));
  return result.state;
}

function appTree() {
  const tabState = act(tabs, createInitialState({ routeNames: tabNames, parentChain: 'tabs' }), TabActions.jumpTo('clube'), tabOptions);
  const appState = createInitialState({ routeNames: stackNames, parentChain: 'app' });
  const app = { ...appState, routes: appState.routes.map(route => ({ ...route, state: tabState })) };
  const origin = tabState.routes[tabState.index].key;
  return { app, origin, tabState };
}

function root(app: NavigationTree): NavigationTree {
  return { index: 0, routes: [{ key: 'app-group', state: app }] };
}

function pushGame(app: ReturnType<typeof appTree>['app']) {
  return act(stack, app, StackActions.push('jogos/[id]', { id: 'hades' }), stackOptions);
}

function walk(origin: string, trees: NavigationTree[]): DetourStatus[] {
  let detour: Detour = { origin };
  return trees.map(tree => {
    const next = followDetour(detour, root(tree));
    detour = next.detour;
    return next.status;
  });
}

test('a sheet stays hidden while the game it opened is on top, and comes back when that game is popped', () => {
  const { app, origin } = appTree();
  assert.equal(focusedRouteKey(root(app)), origin);
  const pushed = pushGame(app);
  const deeper = act(stack, pushed, StackActions.push('perfil/[id]', { id: 'bia' }), stackOptions);
  const backToGame = act(stack, deeper, StackActions.pop(), stackOptions);
  const popped = act(stack, backToGame, StackActions.pop(), stackOptions);
  assert.deepEqual(walk(origin, [pushed, deeper, backToGame, popped]), ['away', 'away', 'away', 'back']);
});

test('a sheet on a tab is gone when the game page leaves for another tab, so it does not pop up later', () => {
  const { app, origin, tabState } = appTree();
  const pushed = pushGame(app);
  const popped = act(stack, pushed, StackActions.pop(), stackOptions);
  const otherTab = act(tabs, tabState, TabActions.jumpTo('inicio'), tabOptions);
  const dismissed = { ...popped, routes: popped.routes.map(route => ({ ...route, state: otherTab })) };
  assert.equal(routeKeyPresent(root(dismissed), origin), true);
  assert.deepEqual(walk(origin, [pushed, dismissed]), ['away', 'gone']);
});

test('the game page is taken as the target even when the first state seen is already the pushed one', () => {
  const { app, origin } = appTree();
  const pushed = pushGame(app);
  const first = followDetour({ origin }, root(pushed));
  assert.equal(first.status, 'away');
  assert.equal(first.detour.target, pushed.routes[1].key);
});

test('a sheet whose screen left the stack is reported gone so it can close', () => {
  const { app, origin } = appTree();
  const replaced = { ...app, routes: [{ key: 'other-tabs', name: '(tabs)', state: { routes: [{ key: 'inicio-2' }] } }] };
  assert.equal(walk(origin, [replaced])[0], 'gone');
  assert.equal(routeKeyPresent(root(app), origin), true);
  assert.equal(routeKeyPresent(undefined, origin), false);
});

test('a partial state without an index focuses its last route', () => {
  assert.equal(focusedRouteKey({ routes: [{ key: 'a' }, { key: 'b', state: { routes: [{ key: 'c' }] } }] }), 'c');
  assert.equal(focusedRouteKey(undefined), undefined);
});

test('a cover of the game already on screen is not a link', () => {
  assert.equal(isGamePath('/jogos/hades', 'hades'), true);
  assert.equal(isGamePath('/jogos/hades/registros', 'hades'), false);
  assert.equal(isGamePath('/jogos/celeste', 'hades'), false);
  assert.equal(isGamePath('/jogos/a%20b', 'a b'), true);
});

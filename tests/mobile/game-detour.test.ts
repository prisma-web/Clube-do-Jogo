import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { detourStatus, focusedRouteKey, isGamePath, routeKeyPresent, type NavigationTree } from '../../apps/mobile/src/lib/game-detour';

const require = createRequire(import.meta.url);
const { StackActions, StackRouter, TabRouter, TabActions } = require('expo-router/build/react-navigation/routers/index.js') as typeof import('expo-router/build/react-navigation/routers');

const stackNames = ['(tabs)', 'jogos/[id]', 'perfil/[id]'];
const tabNames = ['inicio', 'clube', 'biblioteca'];
const stack = StackRouter({});
const tabs = TabRouter({});
const stackOptions = { routeNames: stackNames, routeParamList: {}, routeGetIdList: {} };
const tabOptions = { routeNames: tabNames, routeParamList: {}, routeGetIdList: {} };

function appTree() {
  const tabState = tabs.getStateForAction(tabs.getInitialState(tabOptions), TabActions.jumpTo('clube'), tabOptions);
  assert.ok(tabState);
  const appState = stack.getInitialState(stackOptions);
  const app = { ...appState, routes: appState.routes.map(route => ({ ...route, state: tabState })) };
  const origin = tabState.routes[tabState.index].key;
  return { app, origin };
}

function root(app: NavigationTree): NavigationTree {
  return { index: 0, routes: [{ key: 'app-group', state: app }] };
}

test('a sheet stays hidden while the game it opened is on top, and comes back when that game is popped', () => {
  const { app, origin } = appTree();
  assert.equal(focusedRouteKey(root(app)), origin);
  const pushed = stack.getStateForAction(app, StackActions.push('jogos/[id]', { id: 'hades' }), stackOptions);
  assert.ok(pushed);
  assert.equal(detourStatus(origin, root(pushed)), 'away');
  const deeper = stack.getStateForAction(pushed, StackActions.push('perfil/[id]', { id: 'bia' }), stackOptions);
  assert.ok(deeper);
  assert.equal(detourStatus(origin, root(deeper)), 'away');
  const popped = stack.getStateForAction(stack.getStateForAction(deeper, StackActions.pop(), stackOptions) ?? deeper, StackActions.pop(), stackOptions);
  assert.ok(popped);
  assert.equal(detourStatus(origin, root(popped)), 'back');
});

test('a sheet whose screen left the stack is reported gone so it can close', () => {
  const { app, origin } = appTree();
  const replaced = { ...app, routes: [{ key: 'other-tabs', name: '(tabs)', state: { routes: [{ key: 'inicio-2' }] } }] };
  assert.equal(detourStatus(origin, root(replaced)), 'gone');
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

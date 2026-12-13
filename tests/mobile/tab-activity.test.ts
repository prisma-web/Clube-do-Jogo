import assert from 'node:assert/strict';
import test from 'node:test';
import { TabRouter } from 'expo-router/build/react-navigation/routers/index.js';
import { createGlobalHandler } from '../../apps/mobile/src/shell/crash';
import { TAB_BACK_BEHAVIOR, TAB_ROUTES, TABS_ROUTE, tabOnScreen, type TabNavState } from '../../apps/mobile/src/shell/main-tabs';
import { freezeStep, prepareTab, preparedTab } from '../../apps/mobile/src/shell/tab-activity';

test('a tab thaws in the update that prepares or shows it, and freezes only later, when the app is idle', () => {
  assert.equal(freezeStep({ awake: true, frozen: true }), 'thaw');
  assert.equal(freezeStep({ awake: true, frozen: false }), null);
  assert.equal(freezeStep({ awake: false, frozen: false }), 'freeze-when-idle', 'the tab being left is never frozen inside the tap’s own update');
  assert.equal(freezeStep({ awake: false, frozen: true }), null);
});

test('only one tab is prepared at a time, and clearing forgets it', () => {
  prepareTab('clube');
  assert.equal(preparedTab(), 'clube');
  prepareTab('jogos');
  assert.equal(preparedTab(), 'jogos');
  prepareTab(null);
  assert.equal(preparedTab(), null);
});

test('the tab on screen is the focused main tab, and none while a page or the deck covers the tabs', () => {
  const tabs = (index: number): TabNavState => ({ key: 'tabs', type: 'tab', index, routes: TAB_ROUTES.slice(0, index + 1).map((name) => ({ name })) });
  const root = (routes: TabNavState['routes'], index = routes.length - 1): TabNavState => ({ key: 'root', type: 'stack', index, routes });
  assert.equal(tabOnScreen(root([{ name: TABS_ROUTE, state: tabs(1) }])), 'clube');
  assert.equal(tabOnScreen(root([{ name: TABS_ROUTE }])), 'inicio', 'before the tab navigator reports its state, the anchor tab is on screen');
  assert.equal(tabOnScreen(root([{ name: TABS_ROUTE, state: tabs(1) }, { name: 'jogos/[id]' }])), null);
  assert.equal(tabOnScreen(root([{ name: TABS_ROUTE, state: tabs(1) }, { name: 'c/[slug]/votacao-rapida' }])), null);
});

test('press-in can mount a tab never visited, and the release then only shows it', () => {
  const router = TabRouter({ initialRouteName: TAB_ROUTES[0], backBehavior: TAB_BACK_BEHAVIOR });
  const options = { routeNames: [...TAB_ROUTES], routeParamList: {}, routeGetIdList: {} };
  type State = ReturnType<typeof router.getStateForDeclaredRoutes>;
  const apply = (state: State, action: Parameters<typeof router.getStateForAction>[1]) => {
    const result = router.getStateForAction(state, action, options);
    assert.ok(typeof result === 'object' && result !== null && 'state' in result, `${action.type} was not handled`);
    return result.state as State;
  };
  const start = router.getStateForDeclaredRoutes({ key: 'tabs', type: 'tab', index: 0, routes: [], routeNames: [], stale: false, history: [] } as unknown as State, [...TAB_ROUTES]);
  assert.deepEqual(start.routes.map((route) => route.name), ['inicio'], 'an unvisited tab has no route yet: a jump must not require one');
  const preloaded = apply(start, { type: 'PRELOAD', payload: { name: 'clube' } });
  assert.equal(preloaded.routes[preloaded.index]?.name, 'inicio', 'preparing never switches');
  const clube = preloaded.routes.find((route) => route.name === 'clube');
  assert.ok(clube);
  const shown = apply(preloaded, { type: 'JUMP_TO', payload: { name: 'clube' } });
  assert.equal(shown.routes[shown.index]?.key, clube.key, 'the release shows the very route that press-in mounted');
  const jumped = apply(start, { type: 'JUMP_TO', payload: { name: 'jogos', params: { em: 'listas' } } });
  assert.deepEqual(jumped.routes[jumped.index]?.params, { em: 'listas' }, 'a tab link with a query jumps directly with its params');
});

test('a JS error outside rendering is logged, and only dev builds pass it on to the red screen', () => {
  const seen: unknown[] = [];
  const passed: unknown[] = [];
  const release = createGlobalHandler((error) => passed.push(error), { dev: false, log: (...args) => seen.push(args) });
  release(new Error('boom'), true);
  assert.equal(seen.length, 1);
  assert.equal(passed.length, 0, 'a release build keeps running instead of closing');
  const dev = createGlobalHandler((error) => passed.push(error), { dev: true, log: () => undefined });
  dev(new Error('dev'), false);
  assert.equal(passed.length, 1);
});

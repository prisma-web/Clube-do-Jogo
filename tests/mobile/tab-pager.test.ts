import assert from 'node:assert/strict';
import test from 'node:test';
import { TabRouter } from 'expo-router/build/react-navigation/routers/index.js';
import { nextTabToWarm, slidesBetween, tabOfPath, TAB_BACK_BEHAVIOR, TAB_HREFS, TAB_ROUTES } from '../../apps/mobile/src/shell/tab-pager';

test('every main tab has its own path and is found again from it', () => {
  for (const tab of TAB_ROUTES) assert.equal(tabOfPath(TAB_HREFS[tab]), tab);
  assert.equal(tabOfPath('/jogos?q=zelda'), 'jogos');
  assert.equal(tabOfPath('/jogos/123'), null);
  assert.equal(tabOfPath('/c/outro'), null);
});

test('the pager slides only to a neighbouring main tab, never under a page that is closing', () => {
  assert.equal(slidesBetween('/inicio', '/clube'), true);
  assert.equal(slidesBetween('/biblioteca', '/jogos?q=zelda'), true);
  assert.equal(slidesBetween('/inicio', '/jogos'), false, 'a tap two tabs away jumps without drawing the tab in between');
  assert.equal(slidesBetween('/inicio', '/biblioteca'), false);
  assert.equal(slidesBetween('/jogos/123', '/clube'), false);
  assert.equal(slidesBetween('/clube', '/jogos/123'), false);
});

test('the tabs are prepared one at a time, nearest first and right before left, until all are mounted', () => {
  assert.equal(nextTabToWarm('inicio', new Set(['inicio'])), 'clube');
  assert.equal(nextTabToWarm('inicio', new Set(['inicio', 'clube'])), 'jogos', 'Buscar is ready before a tap from Início');
  assert.equal(nextTabToWarm('inicio', new Set(['inicio', 'clube', 'jogos'])), 'biblioteca');
  assert.equal(nextTabToWarm('clube', new Set(['clube'])), 'jogos');
  assert.equal(nextTabToWarm('clube', new Set(['clube', 'jogos'])), 'inicio');
  assert.equal(nextTabToWarm('clube', new Set(['clube', 'jogos', 'inicio'])), 'biblioteca');
  assert.equal(nextTabToWarm('biblioteca', new Set(['biblioteca'])), 'jogos');
  assert.equal(nextTabToWarm('biblioteca', new Set(['biblioteca', 'jogos'])), 'clube');
  assert.equal(nextTabToWarm('jogos', new Set(TAB_ROUTES)), null);
});

test('a prepared tab stays in the background, a jump focuses it, and back from any tab lands on Início', () => {
  const router = TabRouter({ initialRouteName: TAB_ROUTES[0], backBehavior: TAB_BACK_BEHAVIOR });
  const options = { routeNames: [...TAB_ROUTES], routeParamList: {}, routeGetIdList: {} };
  type State = ReturnType<typeof router.getStateForDeclaredRoutes>;
  const apply = (state: State, action: Parameters<typeof router.getStateForAction>[1]) => {
    const result = router.getStateForAction(state, action, options);
    assert.ok(typeof result === 'object' && result !== null && 'state' in result, `${action.type} was not handled`);
    return result.state as State;
  };
  const focused = (state: State) => state.routes[state.index]?.name;
  let state = router.getStateForDeclaredRoutes({ key: 'tabs', type: 'tab', index: 0, routes: [], routeNames: [], stale: false, history: [] } as unknown as State, [...TAB_ROUTES]);
  assert.equal(focused(state), 'inicio');

  state = apply(state, { type: 'PRELOAD', payload: { name: 'clube' } });
  assert.equal(focused(state), 'inicio');
  assert.equal(state.routes.find((route) => route.name === 'clube')?.isPreloaded, true);

  state = apply(state, { type: 'JUMP_TO', payload: { name: 'clube' } });
  assert.equal(focused(state), 'clube');
  state = apply(state, { type: 'NAVIGATE', payload: { name: 'jogos' } });
  state = apply(state, { type: 'JUMP_TO', payload: { name: 'biblioteca' } });
  assert.equal(focused(state), 'biblioteca');

  state = apply(state, { type: 'GO_BACK' });
  assert.equal(focused(state), 'inicio');
  assert.equal(router.getStateForAction(state, { type: 'GO_BACK' }, options), 'UNHANDLED');
});

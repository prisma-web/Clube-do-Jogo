import assert from 'node:assert/strict';
import test from 'node:test';
import { TabRouter } from 'expo-router/build/react-navigation/routers/index.js';
import { createTabReturns, isTabRoute, onTabRetap, retapTab, tabOfPath, TAB_BACK_BEHAVIOR, TAB_HREFS, TAB_ROUTES } from '../../apps/mobile/src/shell/main-tabs';

test('every main tab has its own path and is found again from it', () => {
  for (const tab of TAB_ROUTES) assert.equal(tabOfPath(TAB_HREFS[tab]), tab);
  assert.equal(tabOfPath('/jogos?q=zelda'), 'jogos');
  assert.equal(tabOfPath('/jogos/123'), null);
  assert.equal(tabOfPath('/c/outro'), null);
  assert.ok(TAB_ROUTES.every(isTabRoute));
  assert.equal(isTabRoute('(tabs)'), false);
});

test('a jump focuses the tapped tab, and back from any tab lands on Início', () => {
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

  state = apply(state, { type: 'JUMP_TO', payload: { name: 'clube' } });
  assert.equal(focused(state), 'clube');
  state = apply(state, { type: 'NAVIGATE', payload: { name: 'jogos' } });
  state = apply(state, { type: 'JUMP_TO', payload: { name: 'biblioteca' } });
  assert.equal(focused(state), 'biblioteca');

  state = apply(state, { type: 'GO_BACK' });
  assert.equal(focused(state), 'inicio');
  assert.equal(router.getStateForAction(state, { type: 'GO_BACK' }, options), 'UNHANDLED');
});

test('tapping the tab already on screen reaches only that tab’s screens, until they leave', () => {
  const calls: string[] = [];
  const offClub = onTabRetap('clube', () => calls.push('clube'));
  const offHome = onTabRetap('inicio', () => calls.push('inicio'));
  assert.equal(retapTab('clube'), true);
  assert.deepEqual(calls, ['clube']);
  offClub();
  assert.equal(retapTab('clube'), false, 'nothing registered: the bar does nothing');
  assert.deepEqual(calls, ['clube']);
  offHome();
  assert.equal(retapTab('inicio'), false);
});

test('a main tab is reopened where it was left, inner tab and filters included', () => {
  const returns = createTabReturns();
  assert.equal(returns.href('clube'), '/clube');
  returns.visit('/clube', { aba: 'votacao' });
  returns.visit('/jogos', { em: 'tudo', q: 'zelda breath' });
  returns.visit('/jogos/123', { aba: 'notas' });
  assert.equal(returns.href('clube'), '/clube?aba=votacao');
  assert.equal(returns.href('jogos'), '/jogos?em=tudo&q=zelda%20breath', 'a page pushed over the tab does not replace it');
  returns.visit('/clube', { aba: undefined });
  assert.equal(returns.href('clube'), '/clube', 'back on the first inner tab, the bare path');
  returns.clear();
  assert.equal(returns.href('jogos'), '/jogos');
});

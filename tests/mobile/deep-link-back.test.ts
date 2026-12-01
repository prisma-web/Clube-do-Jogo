import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import {
  APP_STACK_ANCHOR,
  AUTHENTICATED_INTENT_NAVIGATION_OPTIONS,
} from '../../apps/mobile/src/lib/nav-intent';

const require = createRequire(import.meta.url);
const { getExactRoutes } = require('expo-router/build/getRoutes.js') as typeof import('expo-router/build/getRoutes');
const { getReactNavigationConfig } = require('expo-router/build/getReactNavigationConfig.js') as typeof import('expo-router/build/getReactNavigationConfig');
const { getStateFromPath } = require('expo-router/build/fork/getStateFromPath.js') as typeof import('expo-router/build/fork/getStateFromPath');
const { getNavigateAction } = require('expo-router/build/global-state/getNavigationAction.js') as typeof import('expo-router/build/global-state/getNavigationAction');

const EmptyRoute = () => null;

const loggedInOnLogin = {
  stale: false as const,
  type: 'stack',
  key: 'container',
  index: 0,
  routeNames: ['__root'],
  routes: [{
    key: '__root',
    name: '__root',
    state: {
      stale: false as const,
      type: 'stack',
      key: 'root',
      index: 0,
      routeNames: ['(auth)', '(app)'],
      routes: [{ key: 'auth', name: '(auth)' }],
    },
  }],
};

test('deep link protegido pós-login cria a aba inicial antes do detalhe', () => {
  const files = {
    './_layout.tsx': { default: EmptyRoute },
    './(auth)/_layout.tsx': { default: EmptyRoute },
    './(auth)/login.tsx': { default: EmptyRoute },
    './(app)/_layout.tsx': {
      default: EmptyRoute,
      unstable_settings: { anchor: APP_STACK_ANCHOR },
    },
    './(app)/(tabs)/_layout.tsx': { default: EmptyRoute },
    './(app)/(tabs)/jogo-do-mes.tsx': { default: EmptyRoute },
    './(app)/jogos/[id].tsx': { default: EmptyRoute },
  };
  const context = Object.assign(
    (key: keyof typeof files) => files[key],
    { keys: () => Object.keys(files), resolve: (key: string) => key, id: 'deep-link-back' },
  );
  const routeNode = getExactRoutes(context);
  const config = getReactNavigationConfig(routeNode, true);
  const linkedState = getStateFromPath('/jogos/game-42', config);

  const resolution = getNavigateAction(
    '/jogos/game-42',
    AUTHENTICATED_INTENT_NAVIGATION_OPTIONS,
    { registry: new Map(), routeNode, linking: { config, getStateFromPath: () => linkedState }, redirects: [] },
    'REPLACE',
    AUTHENTICATED_INTENT_NAVIGATION_OPTIONS.withAnchor,
    undefined,
    undefined,
    loggedInOnLogin,
  );

  assert.equal(resolution.status, 'action');
  const { payload } = resolution.action as { payload: { name: string; state: { index: number; routes: { name: string }[] } } };
  assert.equal(payload.name, '(app)');
  assert.deepEqual(payload.state.routes.map(route => route.name), ['(tabs)', 'jogos/[id]']);
  assert.equal(payload.state.index, 1);
});

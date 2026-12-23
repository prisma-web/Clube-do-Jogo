import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { SESSION_NOTICE_DELAY_MS, SESSION_RETRY } from '@clube-do-jogo/domain';

type ViewProps = { children?: ReactNode; testID?: string; accessibilityElementsHidden?: boolean; importantForAccessibility?: string; accessibilityLiveRegion?: string };

const app = { ready: true, userId: null as string | null, isDemo: false, mfaChallenge: null, sessionUnavailable: false, recheckSession: async () => void (rechecks += 1) };
const texts = new Set<string>();
const buttons = new Map<string, () => void>();
let path = '/inicio';
let rechecks = 0;
let behind: ViewProps[] = [];

const View = ({ children, ...props }: ViewProps) => {
  if (props.importantForAccessibility) behind.push(props);
  return children;
};
const Words = ({ children }: { children?: ReactNode }) => {
  const value = String(children);
  useEffect(() => {
    texts.add(value);
    return () => void texts.delete(value);
  }, [value]);
  return null;
};
const Button = ({ title, onPress }: { title: string; onPress: () => void }) => {
  useEffect(() => {
    buttons.set(title, onPress);
    return () => void buttons.delete(title);
  }, [title, onPress]);
  return null;
};

mock.module('react-native', { namedExports: { View, StyleSheet: { absoluteFill: {}, create: (styles: object) => styles } } });
mock.module('react-native-safe-area-context', { namedExports: { useSafeAreaInsets: () => ({ bottom: 0 }) } });
mock.module('react-native-keyboard-controller', { namedExports: { useKeyboardState: () => 0 } });
mock.module('expo-router', { namedExports: { router: { replace() {} }, usePathname: () => path, useGlobalSearchParams: () => ({}) } });
mock.module('expo-splash-screen', { namedExports: { preventAutoHideAsync: async () => true, hideAsync: async () => undefined } });
mock.module('../../apps/mobile/src/areas/auth/links.ts', { namedExports: { returnPath: () => '/inicio' } });
mock.module('../../apps/mobile/src/boot/app-provider.tsx', { namedExports: { useApp: () => app } });
mock.module('../../apps/mobile/src/lib/nav.ts', { namedExports: { go() {} } });
mock.module('../../apps/mobile/src/shell/route.ts', { namedExports: { useBarVisible: () => true } });
mock.module('../../apps/mobile/src/ui/base.tsx', { namedExports: { Text: Words } });
mock.module('../../apps/mobile/src/ui/button.tsx', { namedExports: { Button } });
mock.module('../../apps/mobile/src/ui/feedback.tsx', { namedExports: { EmptyState: ({ title, action }: { title: string; action: ReactNode }) => createElement('div', null, createElement(Words, null, title), action) } });

const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null, createElement: () => node(), createTextNode: () => node() };
function node(): object {
  return { nodeType: 1, tagName: 'DIV', ownerDocument: doc, style: {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, appendChild() {}, removeChild() {}, insertBefore() {} };
}
Object.assign(globalThis, { __DEV__: false, IS_REACT_ACT_ENVIRONMENT: true, window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

const shell = import('../../apps/mobile/src/shell/AuthGate');
let close = async () => {};

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  rechecks = 0;
  Object.assign(app, { userId: null, sessionUnavailable: false });
});
afterEach(async () => {
  await close();
  mock.timers.reset();
});

async function open(state: Partial<typeof app>, at = '/inicio') {
  const { AuthGate, BehindSessionRetry } = await shell;
  const root = createRoot(node() as unknown as Element);
  close = () => act(async () => root.unmount());
  const render = (next: Partial<typeof app>) =>
    act(async () => {
      Object.assign(app, next);
      path = at;
      behind = [];
      root.render(createElement('div', null, createElement(BehindSessionRetry, null, 'telas'), createElement(AuthGate)));
    });
  await render(state);
  return render;
}
const wait = (ms: number) => act(async () => mock.timers.tick(ms));
const covered = () => behind.map(({ importantForAccessibility, accessibilityElementsHidden }) => [importantForAccessibility, accessibilityElementsHidden]);

test('the screen reader reaches the screens only while the session retry does not cover them', async () => {
  const render = await open({ sessionUnavailable: true });
  assert.ok(texts.has(SESSION_RETRY.title));
  assert.deepEqual(covered(), [['no-hide-descendants', true]]);
  await render({ userId: 'member', sessionUnavailable: false });
  assert.equal(texts.has(SESSION_RETRY.title), false);
  assert.deepEqual(covered(), [['auto', false]]);
});

test('an open account waiting for the session keeps its screens and gets one notice with another try', async () => {
  const render = await open({ userId: 'member', sessionUnavailable: true });
  assert.deepEqual(covered(), [['auto', false]]);
  await wait(SESSION_NOTICE_DELAY_MS - 1);
  assert.deepEqual([...texts], []);
  await wait(1);
  assert.deepEqual([...texts], [SESSION_RETRY.waiting]);
  await act(async () => buttons.get(SESSION_RETRY.action)?.());
  assert.equal(rechecks, 1);
  await render({ sessionUnavailable: false });
  assert.deepEqual([...texts], []);
});

test('a session back before the notice shows nothing', async () => {
  const render = await open({ userId: 'member', sessionUnavailable: true });
  await wait(SESSION_NOTICE_DELAY_MS - 1);
  await render({ sessionUnavailable: false });
  await wait(1);
  assert.deepEqual([...texts], []);
});

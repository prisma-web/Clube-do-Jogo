import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AUTH_MESSAGES, EMAIL_CODE_SIGN_IN, emailCodeSentMessage, GOOGLE_SIGN_IN, SUPPORT_PATH, supportLabels } from '@clube-do-jogo/domain';
import { createMobileCfBackend, type MobileCfBackend } from '../../apps/mobile/src/platform/cf-backend';

type ButtonProps = { title: string; disabled?: boolean; loading?: boolean; onPress?: () => void };
type FieldProps = { label: string; value: string; onChangeText(value: string): void; onSubmitEditing?(): void; autoComplete?: string; textContentType?: string; keyboardType?: string };
type Request = { path: string; body: Record<string, unknown> };

const MEMBER = '22222222-2222-4222-8222-222222222222';
const EMAIL = 'caio@hotmail.com';
const buttons = new Map<string, ButtonProps>();
const fields = new Map<string, FieldProps>();
const texts = new Set<string>();
const visited: string[] = [];
const backPresses = new Set<() => boolean>();
const saved = new Map<string, string>();
const app = { ready: true, userId: null as string | null, isDemo: false, mfaChallenge: null, sessionUnavailable: false, error: null as string | null, enterDemo: async () => undefined };
let cf: MobileCfBackend;
let requests: Request[] = [];
let replies: Record<string, () => Response | Promise<Response>> = {};

function useShown<T>(registry: Map<string, T>, name: string, props: T) {
  registry.set(name, props);
  useEffect(() => () => void (registry.get(name) === props && registry.delete(name)), [registry, name, props]);
  return null;
}
const ShownButton = (props: ButtonProps) => useShown(buttons, props.title, props);
const ShownField = (props: FieldProps) => useShown(fields, props.label, props);
function Shown({ children }: { children?: ReactNode }) {
  const value = typeof children === 'string' ? children : '';
  useEffect(() => {
    if (value) texts.add(value);
    return () => void texts.delete(value);
  }, [value]);
  return typeof children === 'string' ? null : children;
}
const Frame = ({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) =>
  createElement('div', null, createElement(Shown, null, title), createElement(Shown, null, subtitle), children);
const passthrough = ({ children }: { children?: ReactNode }) => children;

mock.module('react-native', {
  namedExports: {
    View: passthrough,
    StyleSheet: { create: (styles: object) => styles },
    BackHandler: {
      addEventListener: (_name: string, listener: () => boolean) => {
        backPresses.add(listener);
        return { remove: () => void backPresses.delete(listener) };
      },
    },
  },
});
mock.module('expo-router', {
  namedExports: {
    router: { replace: (path: string) => void visited.push(path) },
    useIsFocused: () => focused,
    useLocalSearchParams: () => ({ next: '/c/clube' }),
    useGlobalSearchParams: () => ({ next: '/c/clube' }),
    usePathname: () => '/entrar',
  },
});
mock.module('expo-splash-screen', { namedExports: { preventAutoHideAsync: async () => true, hideAsync: async () => undefined } });
mock.module('../../apps/mobile/src/shell/SessionRetry.tsx', { namedExports: { SessionNotice: () => null, SessionRetry: () => null } });
mock.module('expo-linking', { namedExports: { createURL: () => 'clubedojogo://auth/callback' } });
mock.module('../../apps/mobile/src/boot/app-provider.tsx', { namedExports: { useApp: () => app } });
mock.module('../../apps/mobile/src/lib/nav.ts', { namedExports: { go: (path: string) => void visited.push(path) } });
mock.module('../../apps/mobile/src/platform/index.ts', { namedExports: { getMobileCf: () => cf, getMobileSupabaseClient: () => null, getMobileSiteUrl: () => null } });
mock.module('../../apps/mobile/src/areas/auth/AuthFrame.tsx', { namedExports: { AuthFrame: Frame } });
mock.module('../../apps/mobile/src/areas/auth/Captcha.tsx', { namedExports: { Captcha: () => null, captchaRequired: false } });
mock.module('../../apps/mobile/src/areas/auth/oauth.ts', { namedExports: { startGoogleSignIn: async () => undefined, startOAuth: async () => undefined, useOAuthProviders: () => [] } });
mock.module('../../apps/mobile/src/ui/base.tsx', { namedExports: { Press: passthrough, Text: passthrough } });
mock.module('../../apps/mobile/src/ui/button.tsx', { namedExports: { Button: ShownButton } });
mock.module('../../apps/mobile/src/ui/controls.tsx', { namedExports: { Segmented: () => null } });
mock.module('../../apps/mobile/src/ui/fields.tsx', { namedExports: { TextField: ShownField } });
mock.module('../../apps/mobile/src/ui/form.tsx', { namedExports: { Notice: Shown } });

const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null, createElement: () => node(), createTextNode: () => node() };
function node(): object {
  return { nodeType: 1, tagName: 'DIV', ownerDocument: doc, style: {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, appendChild() {}, removeChild() {}, insertBefore() {} };
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

Object.assign(globalThis, { __DEV__: false });
const screen = import('../../apps/mobile/src/areas/auth/EntrarScreen');
const gate = import('../../apps/mobile/src/shell/AuthGate');
const settle = () => new Promise((resolve) => setImmediate(resolve));
const limited = (seconds: number) => () => Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'retry-after': String(seconds) } });
let close = async () => {};
let focused = true;

beforeEach(() => {
  mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: Date.parse('2026-12-15T12:00:00Z') });
  requests = [];
  visited.length = 0;
  focused = true;
  saved.clear();
  Object.assign(app, { ready: true, userId: null, isDemo: false, error: null });
  replies = {
    '/v1/auth/methods': () => Response.json({ methods: ['google', 'email_code'] }),
    '/v1/auth/email/start': () => Response.json({ ok: true }, { status: 202 }),
    '/v1/auth/email/verify': () => Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 900, user: { id: MEMBER, email: EMAIL } }),
  };
  cf = createMobileCfBackend(
    { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' },
    {
      createCode: () => 'renewal-code-for-tests',
      storage: { getItem: async (key) => saved.get(key) ?? null, setItem: async (key, value) => void saved.set(key, value), removeItem: async (key) => void saved.delete(key) },
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname;
        requests.push({ path, body: init?.body ? JSON.parse(String(init.body)) : {} });
        return replies[path]();
      },
    },
  );
});
afterEach(async () => {
  await close();
  cf.auth.close();
  mock.timers.reset();
});

async function openScreen() {
  const [{ EntrarScreen }, { AuthGate }] = await Promise.all([screen, gate]);
  const root = createRoot(node() as unknown as Element);
  const render = () => act(async () => {
    root.render(createElement('div', null, createElement(EntrarScreen), createElement(AuthGate)));
    await settle();
  });
  close = () => act(async () => root.unmount());
  await render();
  return render;
}
const press = (title: string) =>
  act(async () => {
    const button = buttons.get(title);
    assert.ok(button && !button.disabled && !button.loading, `${title} can be pressed`);
    button.onPress?.();
    await settle();
    await settle();
  });
const type = (label: string, value: string) =>
  act(async () => {
    const field = fields.get(label);
    assert.ok(field, `${label} is on screen`);
    field.onChangeText(value);
  });
const wait = (ms: number) =>
  act(async () => {
    mock.timers.tick(ms);
    await settle();
  });
const sent = (path: string) => requests.filter((request) => request.path === path).map(({ body }) => body);

async function toCodeStep() {
  const render = await openScreen();
  await press(EMAIL_CODE_SIGN_IN.open);
  await type('E-mail', ` ${EMAIL} `);
  await press(EMAIL_CODE_SIGN_IN.send);
  return render;
}

test('the email code stays hidden while the Worker does not offer it', async () => {
  replies['/v1/auth/methods'] = () => Response.json({ methods: ['google'] });
  await openScreen();
  assert.ok(buttons.has(GOOGLE_SIGN_IN.button));
  assert.equal(buttons.has(EMAIL_CODE_SIGN_IN.open), false);
});

test('a login screen opened offline offers the email code once the Worker answers', async () => {
  const online = replies['/v1/auth/methods'];
  replies['/v1/auth/methods'] = () => Promise.reject(new TypeError('Network request failed'));
  await openScreen();
  assert.equal(buttons.has(EMAIL_CODE_SIGN_IN.open), false);
  replies['/v1/auth/methods'] = online;
  await wait(10_000);
  assert.ok(buttons.has(EMAIL_CODE_SIGN_IN.open));
});

test('the member types the email and the code and lands on the page they came for', async () => {
  const render = await toCodeStep();
  assert.deepEqual(sent('/v1/auth/email/start'), [{ email: EMAIL }]);
  assert.ok(texts.has(emailCodeSentMessage(EMAIL)));
  const field = fields.get(EMAIL_CODE_SIGN_IN.codeLabel);
  assert.deepEqual([field?.autoComplete, field?.textContentType, field?.keyboardType], ['one-time-code', 'oneTimeCode', 'number-pad']);
  await type(EMAIL_CODE_SIGN_IN.codeLabel, '042 517');
  assert.equal(buttons.get(EMAIL_CODE_SIGN_IN.verify)?.disabled, true);
  await act(async () => fields.get(EMAIL_CODE_SIGN_IN.codeLabel)?.onSubmitEditing?.());
  assert.deepEqual(sent('/v1/auth/email/verify'), []);
  await type(EMAIL_CODE_SIGN_IN.codeLabel, '0425 1783');
  await press(EMAIL_CODE_SIGN_IN.verify);
  assert.deepEqual(sent('/v1/auth/email/verify'), [{ email: EMAIL, code: '04251783', platform: 'mobile' }]);
  assert.equal([...saved.values()].includes('refresh'), true);
  assert.deepEqual(visited, []);
  Object.assign(app, { ready: false, userId: MEMBER });
  await render();
  assert.deepEqual(visited, ['/c/clube']);
  app.ready = true;
  await render();
  assert.deepEqual(visited, ['/c/clube']);
});

test('a session that fails to load after a good code shows the error and lets the member try again', async () => {
  const render = await toCodeStep();
  await type(EMAIL_CODE_SIGN_IN.codeLabel, '04251783');
  await press(EMAIL_CODE_SIGN_IN.verify);
  app.error = 'Não foi possível restaurar sua sessão.';
  await render();
  assert.ok(texts.has('Não foi possível restaurar sua sessão.'));
  await press(EMAIL_CODE_SIGN_IN.open);
  await press(EMAIL_CODE_SIGN_IN.send);
  assert.ok(fields.has(EMAIL_CODE_SIGN_IN.codeLabel));
});

test('a wrong code says so, empties the field and keeps the step open', async () => {
  replies['/v1/auth/email/verify'] = () => Response.json({ error: 'invalid_code' }, { status: 401 });
  await toCodeStep();
  await type(EMAIL_CODE_SIGN_IN.codeLabel, '00000000');
  await press(EMAIL_CODE_SIGN_IN.verify);
  assert.ok(texts.has('Código incorreto ou vencido. Confira o último e-mail ou peça outro código.'));
  assert.equal(fields.get(EMAIL_CODE_SIGN_IN.codeLabel)?.value, '');
  assert.deepEqual(visited, []);
});

test('the code can be sent again only after a minute', async () => {
  await toCodeStep();
  assert.equal(buttons.get('Reenviar código em 60 s')?.disabled, true);
  await wait(18_000);
  assert.equal(buttons.get('Reenviar código em 42 s')?.disabled, true);
  await wait(42_000);
  await press(EMAIL_CODE_SIGN_IN.resend);
  assert.equal(sent('/v1/auth/email/start').length, 2);
  assert.equal(buttons.get('Reenviar código em 60 s')?.disabled, true);
});

const NOT_SENT = 'Nenhum código novo foi enviado. Se você já recebeu um, digite-o abaixo.';
const promisesDelivery = () => [...texts].some((text) => /chega em instantes/.test(text));

test('a first request refused by the limit never promises a code, not even once the wait is over', async () => {
  const accepted = replies['/v1/auth/email/start'];
  replies['/v1/auth/email/start'] = limited(40);
  await toCodeStep();
  assert.ok(texts.has(NOT_SENT));
  assert.ok(texts.has('Muitos pedidos seguidos. Para pedir outro código, espere 40 s.'));
  assert.equal(promisesDelivery(), false);
  await wait(40_000);
  assert.ok(texts.has(NOT_SENT));
  assert.equal([...texts].some((text) => /espere/.test(text)), false);
  assert.equal(promisesDelivery(), false);
  replies['/v1/auth/email/start'] = accepted;
  await press(EMAIL_CODE_SIGN_IN.resend);
  assert.ok(texts.has(emailCodeSentMessage(EMAIL)));
  assert.equal(texts.has(NOT_SENT), false);
});

test('a resend refused by the limit stops promising the code of the first request', async () => {
  await toCodeStep();
  assert.equal(promisesDelivery(), true);
  await wait(60_000);
  replies['/v1/auth/email/start'] = limited(3000);
  await press(EMAIL_CODE_SIGN_IN.resend);
  assert.ok(texts.has(NOT_SENT));
  assert.ok(texts.has('Muitos pedidos seguidos. Para pedir outro código, espere 50 min.'));
  assert.equal(promisesDelivery(), false);
});

test('a member who asked too soon can still type the code they already have', async () => {
  replies['/v1/auth/email/start'] = limited(40);
  await toCodeStep();
  assert.equal(buttons.get('Reenviar código em 40 s')?.disabled, true);
  await type(EMAIL_CODE_SIGN_IN.codeLabel, '04251783');
  await press(EMAIL_CODE_SIGN_IN.verify);
  assert.equal(sent('/v1/auth/email/verify').length, 1);
});

test('an address that is not an email never leaves the phone, and a dropped connection says so', async () => {
  await openScreen();
  await press(EMAIL_CODE_SIGN_IN.open);
  await type('E-mail', 'caio@');
  await press(EMAIL_CODE_SIGN_IN.send);
  assert.ok(texts.has('Confira o endereço de e-mail.'));
  assert.deepEqual(sent('/v1/auth/email/start'), []);
  replies['/v1/auth/email/start'] = () => Promise.reject(new TypeError('Network request failed'));
  await type('E-mail', EMAIL);
  await press(EMAIL_CODE_SIGN_IN.send);
  assert.ok(texts.has(AUTH_MESSAGES.network));
  assert.ok(fields.has('E-mail'));
});

test('the Android back button walks from the code to the email and to the two options', async () => {
  await toCodeStep();
  const back = () => act(async () => void [...backPresses].at(-1)?.());
  await back();
  assert.equal(fields.get('E-mail')?.value, ` ${EMAIL} `);
  await back();
  assert.ok(buttons.has(GOOGLE_SIGN_IN.button));
  assert.equal(backPresses.size, 0);
});

test('help opened from the code step takes the back button, and the step is still there on return', async () => {
  const render = await toCodeStep();
  await press(supportLabels.codeMissing);
  assert.deepEqual(visited, [SUPPORT_PATH]);
  focused = false;
  await render();
  assert.equal(backPresses.size, 0);
  focused = true;
  await render();
  assert.equal(backPresses.size, 1);
  assert.ok(buttons.has(EMAIL_CODE_SIGN_IN.verify));
});

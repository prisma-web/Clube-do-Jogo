import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type { AuthChangeEvent, AuthSession } from '../port';
import { CF_AUTH_REFRESH_MARGIN_MS, CF_AUTH_RETRY_MS, CF_AUTH_ABANDON_MS, CF_AUTH_DEVICE_MS, CF_AUTH_SIGN_IN_MS, CF_AUTH_SIGN_OUT_MS, CF_AUTH_TIMEOUT_MS, CfAuthError, createCfAuthPort, type CfAuthOptions, type CfAuthPort, type RefreshTokenStore } from './cf-auth';

const USER = '11111111-1111-4111-8111-111111111111';
const START = Date.parse('2026-12-13T12:00:00Z');
const TTL_S = 900;

type Call = { path: string; method: string; body: Record<string, unknown>; credentials?: RequestCredentials; authorization: string | null };
type Reply = Response | Promise<Response>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function tokens(n: number, refreshToken?: string) {
  return Response.json({
    access_token: `access-${n}`,
    token_type: 'bearer',
    expires_in: TTL_S,
    user: { id: USER, email: 'ana@example.com' },
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
  });
}

const untilAborted = <T>(answer: Promise<T>, signal: AbortSignal | null | undefined) =>
  new Promise<T>((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason));
    answer.then(resolve, reject);
  });

class MemoryStore implements RefreshTokenStore {
  constructor(public token: string | null = null) {}
  writes: Array<string | null> = [];
  async get() {
    return this.token;
  }
  async set(token: string) {
    this.writes.push(token);
    this.token = token;
  }
  async clear() {
    this.writes.push(null);
    this.token = null;
  }
}

class FlakyStore extends MemoryStore {
  failWrite = false;
  failClear = false;
  failGet = false;
  override async get() {
    if (this.failGet) throw new Error('Keychain read failed');
    return super.get();
  }
  override async set(token: string) {
    if (this.failWrite) throw new Error('Keychain locked');
    return super.set(token);
  }
  override async clear() {
    if (this.failClear) throw new Error('Keychain delete failed');
    return super.clear();
  }
}

const ports: CfAuthPort[] = [];

afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  mock.timers.reset();
});

function setup(options: Partial<CfAuthOptions> = {}, routes: Partial<Record<string, (call: Call) => Reply>> = {}) {
  const clock = { now: START };
  const calls: Call[] = [];
  let issued = 0;
  const handlers: Record<string, (call: Call) => Reply> = {
    '/v1/auth/refresh': call => {
      issued += 1;
      return tokens(issued, call.body.refresh_token ? `rotated-${issued}` : undefined);
    },
    '/v1/auth/logout': () => new Response(null, { status: 204 }),
    '/v1/auth/me': () => Response.json({ user_id: USER }),
    '/v1/auth/exchange': () => tokens(100, 'first-refresh'),
    ...routes,
  } as Record<string, (call: Call) => Reply>;
  const port = createCfAuthPort({
    baseUrl: 'https://api.test/',
    platform: 'web',
    now: () => clock.now,
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const call: Call = {
        path: url.pathname,
        method: init?.method ?? 'GET',
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
        credentials: init?.credentials,
        authorization: new Headers(init?.headers).get('authorization'),
      };
      calls.push(call);
      const handler = handlers[url.pathname];
      if (!handler) throw new Error(`unexpected ${url.pathname}`);
      return handler(call);
    },
    ...options,
  });
  ports.push(port);
  const events: Array<[AuthChangeEvent, AuthSession | null]> = [];
  return { port, calls, clock, events, record: () => port.onChange((event, session) => events.push([event, session])) };
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve));
}

const paths = (calls: Call[]) => calls.map(call => call.path);

describe('createCfAuthPort on the web', () => {
  it('loads the session from the refresh cookie with credentials included and announces INITIAL_SESSION', async () => {
    const { port, calls, events, record } = setup();
    record();
    const session = await port.session();
    await flush();
    assert.deepEqual(session, { userId: USER, accessToken: 'access-1', expiresAt: START / 1000 + TTL_S, email: 'ana@example.com' });
    assert.deepEqual(paths(calls), ['/v1/auth/refresh']);
    assert.equal(calls[0].credentials, 'include');
    assert.deepEqual(calls[0].body, {});
    assert.deepEqual(events, [['INITIAL_SESSION', session]]);
  });

  it('coalesces concurrent session() and getAccessToken() calls into one refresh request', async () => {
    const gate = deferred<Response>();
    const { port, calls } = setup({}, { '/v1/auth/refresh': () => gate.promise });
    const pending = [port.session(), port.getAccessToken(), port.session(), port.getAccessToken(), port.verifiedUserId()];
    await flush();
    assert.deepEqual(paths(calls), ['/v1/auth/refresh']);
    gate.resolve(tokens(7));
    const [first, token, third, again, verified] = await Promise.all(pending);
    assert.equal(first?.accessToken, 'access-7');
    assert.equal(token, 'access-7');
    assert.equal(third, first);
    assert.equal(again, 'access-7');
    assert.equal(verified, USER);
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/me']);
  });

  it('reuses the access token until 60 s before expiry, then refreshes once and emits TOKEN_REFRESHED', async () => {
    const { port, calls, clock, events, record } = setup();
    record();
    await port.session();
    await flush();
    clock.now = START + (TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS - 1);
    assert.equal(await port.getAccessToken(), 'access-1');
    clock.now += 1;
    assert.equal(await port.getAccessToken(), 'access-2');
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/refresh']);
    assert.deepEqual(
      events.map(([event]) => event),
      ['INITIAL_SESSION', 'TOKEN_REFRESHED'],
    );
  });

  it('refreshes on its own before expiry and stops refreshing after close()', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { port, calls, clock } = setup();
    await port.session();
    clock.now = START + TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS;
    mock.timers.tick(TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS);
    await flush();
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/refresh']);
    port.close();
    clock.now += TTL_S * 1000;
    mock.timers.tick(TTL_S * 1000);
    await flush();
    assert.equal(calls.length, 2);
  });

  it('forces a refresh on demand even when the token is still fresh', async () => {
    const { port, calls } = setup();
    assert.equal(await port.getAccessToken(), 'access-1');
    assert.equal(await port.getAccessToken({ forceRefresh: true }), 'access-2');
    assert.equal(calls.length, 2);
  });

  it('keeps a still-valid token through a transient refresh failure and throws once it has expired', async () => {
    let fail = false;
    let issued = 0;
    const { port, clock } = setup({}, {
      '/v1/auth/refresh': () => (fail ? Response.json({ error: 'internal' }, { status: 500 }) : tokens(++issued)),
    });
    await port.session();
    fail = true;
    clock.now = START + TTL_S * 1000 - 1_000;
    assert.equal(await port.getAccessToken(), 'access-1');
    clock.now = START + TTL_S * 1000;
    await assert.rejects(port.getAccessToken(), (error: unknown) => error instanceof CfAuthError && error.status === 500 && error.code === 'internal');
  });

  it('returns no session without announcing SIGNED_OUT when there is no refresh cookie, and asks only once', async () => {
    const { port, calls, events, record } = setup({}, { '/v1/auth/refresh': () => Response.json({ error: 'invalid_grant' }, { status: 401 }) });
    record();
    assert.equal(await port.session(), null);
    await flush();
    assert.deepEqual(events, [['INITIAL_SESSION', null]]);
    assert.equal(await port.getAccessToken(), null);
    assert.equal(await port.getAccessToken({ forceRefresh: true }), null);
    assert.equal(await port.verifiedUserId(), null);
    assert.deepEqual(paths(calls), ['/v1/auth/refresh']);
  });

  it('signs out when a refresh is refused after a session existed', async () => {
    let refused = false;
    const { port, clock, events, record } = setup({}, {
      '/v1/auth/refresh': () => (refused ? Response.json({ error: 'refresh_token_reused' }, { status: 401 }) : tokens(1)),
    });
    record();
    await port.session();
    await flush();
    refused = true;
    clock.now = START + TTL_S * 1000;
    assert.equal(await port.getAccessToken(), null);
    assert.deepEqual(
      events.map(([event]) => event),
      ['INITIAL_SESSION', 'SIGNED_OUT'],
    );
  });

  it('maps local, global and others to the server scopes and keeps the session on others', async () => {
    for (const [scope, server] of [
      ['local', 'current'],
      ['global', 'all'],
    ] as const) {
      const { port, calls, events, record } = setup();
      await port.session();
      record();
      await flush();
      await port.signOut(scope);
      const logout = calls.find(call => call.path === '/v1/auth/logout');
      assert.deepEqual(logout?.body, { scope: server });
      assert.equal(logout?.credentials, 'include');
      assert.deepEqual(events.at(-1), ['SIGNED_OUT', null]);
      assert.equal(await port.session(), null);
      assert.equal(calls.filter(call => call.path === '/v1/auth/refresh').length, 1);
    }

    const { port, calls, events, record } = setup();
    await port.session();
    record();
    await flush();
    await port.signOut('others');
    assert.deepEqual(calls.at(-1)?.body, { scope: 'others' });
    assert.equal(await port.getAccessToken(), 'access-1');
    assert.deepEqual(
      events.map(([event]) => event),
      ['INITIAL_SESSION'],
    );
  });

  it('clears the session and emits SIGNED_OUT even when the logout request fails, then rejects', async () => {
    const { port, calls, events, record } = setup({}, { '/v1/auth/logout': () => Promise.reject(new TypeError('network down')) });
    await port.session();
    record();
    await flush();
    await assert.rejects(port.signOut(), { status: 0, code: 'sign_out_unconfirmed' });
    assert.deepEqual(events.at(-1), ['SIGNED_OUT', null]);
    assert.equal(await port.session(), null);
    assert.equal(await port.getAccessToken({ forceRefresh: true }), null);
    assert.equal(calls.filter(call => call.path === '/v1/auth/refresh').length, 1);
  });

  it('never lets a refresh that started before signOut resurrect the session', async () => {
    const gate = deferred<Response>();
    let issued = 0;
    const { port, clock, events, record } = setup({}, { '/v1/auth/refresh': () => (issued++ === 0 ? tokens(1) : gate.promise) });
    await port.session();
    record();
    await flush();
    clock.now = START + TTL_S * 1000;
    const racing = port.getAccessToken();
    await flush();
    await port.signOut();
    gate.resolve(tokens(2));
    assert.equal(await racing, null);
    assert.equal(await port.session(), null);
    assert.deepEqual(
      events.map(([event]) => event),
      ['INITIAL_SESSION', 'SIGNED_OUT'],
    );
  });

  it('verifies the user with the bearer token and signs out on 401, throwing on server errors', async () => {
    let status = 200;
    const { port, calls, events, record } = setup({}, {
      '/v1/auth/me': () => (status === 200 ? Response.json({ user_id: USER }) : Response.json({ error: 'x' }, { status })),
    });
    record();
    assert.equal(await port.verifiedUserId(), USER);
    assert.equal(calls.at(-1)?.authorization, 'Bearer access-1');
    status = 503;
    await assert.rejects(port.verifiedUserId(), (error: unknown) => error instanceof CfAuthError && error.status === 503);
    status = 401;
    assert.equal(await port.verifiedUserId(), null);
    await flush();
    assert.deepEqual(events.at(-1), ['SIGNED_OUT', null]);
  });

  it('delivers INITIAL_SESSION only to listeners still subscribed and survives re-entrant unsubscribes', async () => {
    const { port, clock } = setup();
    const early: string[] = [];
    port.onChange(event => early.push(event))();
    const seen: string[] = [];
    let stopSecond = () => undefined as void;
    const stopFirst = port.onChange(event => {
      seen.push(`first:${event}`);
      stopFirst();
      stopSecond();
    });
    stopSecond = port.onChange(event => seen.push(`second:${event}`));
    const third = port.onChange(event => seen.push(`third:${event}`));
    await port.session();
    await flush();
    assert.deepEqual(early, []);
    assert.deepEqual(seen, ['first:INITIAL_SESSION', 'third:INITIAL_SESSION']);
    clock.now = START + TTL_S * 1000;
    await port.getAccessToken();
    assert.deepEqual(seen, ['first:INITIAL_SESSION', 'third:INITIAL_SESSION', 'third:TOKEN_REFRESHED']);
    third();
  });

  it('builds the Google start URL for the web and for the app with PKCE', () => {
    const { port } = setup();
    assert.equal(port.googleStartUrl({ platform: 'web', next: '/c/clube' }), 'https://api.test/v1/auth/google/start?platform=web&next=%2Fc%2Fclube');
    const app = new URL(port.googleStartUrl({ platform: 'mobile', redirectUri: 'clubedojogo://auth/callback', codeChallenge: 'c'.repeat(43) }));
    assert.equal(app.searchParams.get('platform'), 'mobile');
    assert.equal(app.searchParams.get('redirect_uri'), 'clubedojogo://auth/callback');
    assert.equal(app.searchParams.get('code_challenge'), 'c'.repeat(43));
    assert.equal(app.searchParams.has('next'), false);
  });

  it('rearms the proactive refresh when its timer fires a little before the margin', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { port, calls, clock } = setup();
    await port.session();
    const due = TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS;
    clock.now = START + due - 1;
    mock.timers.tick(due);
    await flush();
    assert.deepEqual(paths(calls), ['/v1/auth/refresh']);
    clock.now += 1;
    mock.timers.tick(1);
    await flush();
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/refresh']);
    assert.equal(await port.getAccessToken(), 'access-2');
  });

  it('retries the proactive refresh after a transient failure while the token is still valid', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let fail = false;
    let issued = 0;
    const { port, calls, clock } = setup({}, {
      '/v1/auth/refresh': () => (fail ? Response.json({ error: 'unavailable' }, { status: 503 }) : tokens(++issued)),
    });
    await port.session();
    fail = true;
    const due = TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS;
    clock.now = START + due;
    mock.timers.tick(due);
    await flush();
    assert.equal(calls.length, 2);
    fail = false;
    clock.now += CF_AUTH_RETRY_MS;
    mock.timers.tick(CF_AUTH_RETRY_MS);
    await flush();
    assert.equal(calls.length, 3);
    assert.equal(await port.getAccessToken(), 'access-2');
    assert.equal(calls.length, 3);
  });

  it('refreshes once and verifies again when /v1/auth/me rejects a token the refresh cookie can renew', async () => {
    const { port, calls, events, record } = setup({}, {
      '/v1/auth/me': call => (call.authorization === 'Bearer access-1' ? Response.json({ error: 'invalid_token' }, { status: 401 }) : Response.json({ user_id: USER })),
    });
    record();
    await flush();
    assert.equal(await port.verifiedUserId(), USER);
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/me', '/v1/auth/refresh', '/v1/auth/me']);
    assert.equal(calls.at(-1)?.authorization, 'Bearer access-2');
    assert.equal(events.some(([event]) => event === 'SIGNED_OUT'), false);
    assert.equal((await port.session())?.accessToken, 'access-2');
  });

  it('skips the forced refresh when the rejected token was already replaced', async () => {
    const { port, calls } = setup();
    assert.equal(await port.getAccessToken(), 'access-1');
    assert.equal(await port.getAccessToken({ forceRefresh: true, rejectedToken: 'access-1' }), 'access-2');
    assert.equal(await port.getAccessToken({ forceRefresh: true, rejectedToken: 'access-1' }), 'access-2');
    assert.equal(await port.getAccessToken({ forceRefresh: true }), 'access-3');
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/refresh', '/v1/auth/refresh']);
  });

  it('rejects token responses whose expires_in is not a positive finite number', async () => {
    for (const expiresIn of [0, -5, null, 'NaN']) {
      const { port } = setup({}, {
        '/v1/auth/refresh': () => new Response(`{"access_token":"a","expires_in":${expiresIn === 'NaN' ? '"NaN"' : String(expiresIn)},"user":{"id":"${USER}"}}`),
      });
      await assert.rejects(port.session(), (error: unknown) => error instanceof CfAuthError && error.code === 'invalid_response');
    }
    const { port } = setup({}, { '/v1/auth/refresh': () => new Response(`{"access_token":"a","expires_in":1e999,"user":{"id":"${USER}"}}`) });
    await assert.rejects(port.session(), (error: unknown) => error instanceof CfAuthError && error.code === 'invalid_response');
  });

  it('refuses exchangeCode on the web, where the cookie carries the session', async () => {
    const { port } = setup();
    await assert.rejects(port.exchangeCode('code', 'verifier'), /refresh cookie/);
  });
});

describe('the email code sign-in', () => {
  const MEMBER_EMAIL = 'caio@hotmail.com';
  const limited = () => Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'retry-after': '40' } });

  it('is offered only when the Worker lists it, and an older Worker without the route does not', async () => {
    let reply = () => Response.json({ methods: ['google', 'email_code'] });
    const { port } = setup({}, { '/v1/auth/methods': () => reply() });
    assert.equal(await port.emailCodeAvailable(), true);
    reply = () => Response.json({ methods: ['google'] });
    assert.equal(await port.emailCodeAvailable(), false);
    reply = () => Response.json({ error: 'not_found' }, { status: 404 });
    assert.equal(await port.emailCodeAvailable(), false);
    reply = () => Response.json({ error: 'internal' }, { status: 500 });
    await assert.rejects(port.emailCodeAvailable(), { status: 500 });
  });

  it('asks for a code and reports how long to wait when the Worker limits it', async () => {
    let reply = () => Response.json({ ok: true }, { status: 202 });
    const { port, calls } = setup({}, { '/v1/auth/email/start': () => reply() });
    await port.startEmailCode(MEMBER_EMAIL);
    assert.deepEqual(calls.map(({ path, method, body }) => ({ path, method, body })), [{ path: '/v1/auth/email/start', method: 'POST', body: { email: MEMBER_EMAIL } }]);
    reply = limited;
    await assert.rejects(port.startEmailCode(MEMBER_EMAIL), { status: 429, code: 'rate_limited', retryAfterSeconds: 40 });
  });

  it('signs the web in with credentials included, and the session needs no refresh', async () => {
    const { port, calls, events, record } = setup({}, {
      '/v1/auth/refresh': () => Response.json({ error: 'invalid_grant' }, { status: 401 }),
      '/v1/auth/email/verify': () => tokens(50),
    });
    record();
    await flush();
    const session = await port.verifyEmailCode(MEMBER_EMAIL, '04251783');
    const call = calls.at(-1);
    assert.equal(call?.credentials, 'include');
    assert.deepEqual(call?.body, { email: MEMBER_EMAIL, code: '04251783', platform: 'web' });
    assert.equal(session.accessToken, 'access-50');
    assert.equal(await port.getAccessToken(), 'access-50');
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/email/verify']);
    assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION', 'SIGNED_IN']);
  });

  it('signs the app in without cookies and stores the refresh token', async () => {
    const store = new MemoryStore();
    const { port, calls } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/email/verify': () => tokens(50, 'email-refresh') });
    assert.equal((await port.verifyEmailCode(MEMBER_EMAIL, '04251783')).userId, USER);
    assert.equal(calls[0].credentials, undefined);
    assert.equal(calls[0].body.platform, 'mobile');
    assert.equal(store.token, 'email-refresh');
  });

  it('rejects a wrong code, and an app reply without a refresh token, without opening a session', async () => {
    const store = new MemoryStore();
    let reply = () => Response.json({ error: 'invalid_code' }, { status: 401 });
    const { port, events, record } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/email/verify': () => reply() });
    record();
    await assert.rejects(port.verifyEmailCode(MEMBER_EMAIL, '00000000'), { status: 401, code: 'invalid_code' });
    reply = () => tokens(50);
    await assert.rejects(port.verifyEmailCode(MEMBER_EMAIL, '04251783'), { code: 'invalid_response' });
    await flush();
    assert.equal(await port.getAccessToken(), null);
    assert.equal(store.token, null);
    assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION']);
  });

  it('forgets a sign-out the server never confirmed, because the new cookie replaced the old one', async () => {
    let left: string | null = '';
    const { port, calls } = setup(
      {
        browserSession: {
          opened: () => null,
          left: () => left,
          open: () => void (left = null),
          leave: () => true,
          ended: () => void (left = null),
          exclusive: run => run(),
        },
      },
      { '/v1/auth/logout': () => Promise.reject(new TypeError('network down')), '/v1/auth/email/verify': () => tokens(50) },
    );
    assert.equal(await port.session(), null);
    await flush();
    assert.equal(left, '');
    await port.verifyEmailCode(MEMBER_EMAIL, '04251783');
    assert.equal(left, null);
    assert.equal(await port.getAccessToken(), 'access-50');
    assert.deepEqual(paths(calls), ['/v1/auth/refresh', '/v1/auth/logout', '/v1/auth/logout', '/v1/auth/email/verify']);
  });

  it('announces a sign-in made while the first renewal hangs as a sign-in', async () => {
    const gate = deferred<Response>();
    const { port, events, record } = setup({}, { '/v1/auth/refresh': () => gate.promise, '/v1/auth/email/verify': () => tokens(50) });
    record();
    await port.verifyEmailCode(MEMBER_EMAIL, '04251783');
    gate.resolve(tokens(1));
    await flush();
    assert.deepEqual(events.map(([event, session]) => [event, session?.accessToken]), [['SIGNED_IN', 'access-50']]);
  });

  it('drops a code confirmed after the member signed out', async () => {
    const gate = deferred<Response>();
    const store = new MemoryStore('old-refresh');
    const { port } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/email/verify': () => gate.promise });
    const pending = assert.rejects(port.verifyEmailCode(MEMBER_EMAIL, '04251783'), { code: 'superseded' });
    await port.signOut();
    gate.resolve(tokens(50, 'email-refresh'));
    await pending;
    assert.equal(store.token, null);
  });
});

describe('createCfAuthPort in the app', () => {
  it('requires a refresh token store', () => {
    assert.throws(() => createCfAuthPort({ baseUrl: 'https://api.test', platform: 'mobile' }), /refreshTokenStore/);
  });

  it('exchanges the deep-link code, stores the refresh token and emits SIGNED_IN', async () => {
    const store = new MemoryStore();
    const { port, calls, events, record } = setup({ platform: 'mobile', refreshTokenStore: store });
    record();
    await flush();
    const session = await port.exchangeCode('exchange-code', 'v'.repeat(43));
    assert.equal(session.accessToken, 'access-100');
    assert.deepEqual(calls.at(-1)?.body, { code: 'exchange-code', code_verifier: 'v'.repeat(43) });
    assert.equal(store.token, 'first-refresh');
    assert.deepEqual(events, [
      ['INITIAL_SESSION', null],
      ['SIGNED_IN', session],
    ]);
    assert.equal(await port.getAccessToken(), 'access-100');
  });

  it('refreshes with the stored token in the body, rotates it and keeps it on a grace reply', async () => {
    const store = new MemoryStore('stored');
    let grace = false;
    let issued = 0;
    const { port, calls, clock } = setup(
      { platform: 'mobile', refreshTokenStore: store },
      { '/v1/auth/refresh': call => (grace ? tokens(++issued) : tokens(++issued, `rotated-from-${String(call.body.refresh_token)}`)) },
    );
    assert.equal(await port.getAccessToken(), 'access-1');
    assert.deepEqual(calls[0].body, { refresh_token: 'stored' });
    assert.equal(calls[0].credentials, undefined);
    assert.equal(store.token, 'rotated-from-stored');
    grace = true;
    clock.now = START + TTL_S * 1000;
    assert.equal(await port.getAccessToken(), 'access-2');
    assert.equal(store.token, 'rotated-from-stored');
  });

  it('skips the network when nothing is stored', async () => {
    const { port, calls } = setup({ platform: 'mobile', refreshTokenStore: new MemoryStore() });
    assert.equal(await port.session(), null);
    assert.equal(calls.length, 0);
  });

  it('logs out with the stored token and clears the store even when the request fails', async () => {
    const store = new MemoryStore('stored');
    const { port, calls } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/logout': () => Response.json({ error: 'internal' }, { status: 500 }) });
    await port.session();
    await assert.rejects(port.signOut('global'), (error: unknown) => error instanceof CfAuthError && error.status === 500 && error.code === 'sign_out_unconfirmed');
    assert.deepEqual(calls.at(-1)?.body, { scope: 'all', refresh_token: 'rotated-1' });
    assert.equal(store.token, null);
    assert.equal(await port.session(), null);
  });

  it('keeps the stored token when signing out other devices', async () => {
    const store = new MemoryStore('stored');
    const { port, calls } = setup({ platform: 'mobile', refreshTokenStore: store });
    await port.session();
    await port.signOut('others');
    assert.deepEqual(calls.at(-1)?.body, { scope: 'others', refresh_token: 'rotated-1' });
    assert.equal(store.token, 'rotated-1');
    assert.equal(await port.getAccessToken(), 'access-1');
  });

  it('drops the rotated token of a refresh that finishes after signOut', async () => {
    const store = new MemoryStore('stored');
    const gate = deferred<Response>();
    const { port } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/refresh': () => gate.promise });
    const racing = port.session();
    await flush();
    const signingOut = port.signOut();
    gate.resolve(tokens(9, 'rotated-late'));
    await signingOut;
    assert.equal(await racing, null);
    assert.equal(store.token, null);
    assert.equal(store.writes.includes('rotated-late'), false);
    assert.equal(await port.session(), null);
  });

  it('keeps the session and the newest refresh token in memory when the keychain refuses the rotated token', async () => {
    const store = new FlakyStore('T1');
    let issued = 0;
    const { port, calls, clock, events, record } = setup(
      { platform: 'mobile', refreshTokenStore: store },
      { '/v1/auth/refresh': call => tokens(++issued, `T${Number(String(call.body.refresh_token).slice(1)) + 1}`) },
    );
    store.failWrite = true;
    record();
    assert.equal(await port.getAccessToken(), 'access-1');
    await flush();
    assert.equal(store.token, 'T1');
    clock.now = START + 10_001;
    store.failWrite = false;
    assert.equal(await port.getAccessToken({ forceRefresh: true }), 'access-2');
    assert.deepEqual(
      calls.map(call => call.body.refresh_token),
      ['T1', 'T2'],
    );
    assert.equal(store.token, 'T3');
    assert.equal(events.some(([event]) => event === 'SIGNED_OUT'), false);
    assert.equal((await port.session())?.accessToken, 'access-2');
  });

  it('saves the refresh token it kept in memory once the keychain unlocks', async () => {
    const store = new FlakyStore('T1');
    let grace = false;
    const { port, clock } = setup(
      { platform: 'mobile', refreshTokenStore: store },
      { '/v1/auth/refresh': () => (grace ? tokens(2) : tokens(1, 'T2')) },
    );
    store.failWrite = true;
    assert.equal(await port.getAccessToken(), 'access-1');
    assert.equal(store.token, 'T1');
    store.failWrite = false;
    grace = true;
    clock.now = START + TTL_S * 1000;
    assert.equal(await port.getAccessToken(), 'access-2');
    assert.equal(store.token, 'T2');
  });

  it('logs out, clears the session and emits SIGNED_OUT before rethrowing when the keychain refuses the delete', async () => {
    const store = new FlakyStore('stored');
    const { port, calls, events, record } = setup({ platform: 'mobile', refreshTokenStore: store });
    record();
    await port.session();
    await flush();
    store.failClear = true;
    await assert.rejects(port.signOut(), /Keychain delete failed/);
    assert.deepEqual(calls.at(-1)?.path, '/v1/auth/logout');
    assert.deepEqual(calls.at(-1)?.body, { scope: 'current', refresh_token: 'rotated-1' });
    assert.deepEqual(events.at(-1), ['SIGNED_OUT', null]);
    assert.equal(await port.session(), null);
    assert.equal(await port.getAccessToken({ forceRefresh: true }), null);
    assert.equal(calls.filter(call => call.path === '/v1/auth/refresh').length, 1);
  });

  it('still signs out locally when the keychain cannot be read', async () => {
    const store = new FlakyStore('stored');
    const { port, calls, events, record } = setup({ platform: 'mobile', refreshTokenStore: store });
    store.failGet = true;
    store.failClear = true;
    record();
    await flush();
    await assert.rejects(port.signOut(), /Keychain read failed/);
    assert.deepEqual(events, [
      ['INITIAL_SESSION', null],
      ['SIGNED_OUT', null],
    ]);
    assert.equal(await port.session(), null);
    assert.deepEqual(calls, []);
  });

  it('emits SIGNED_OUT when a refused refresh cannot delete the stored token', async () => {
    const store = new FlakyStore('stored');
    let refused = false;
    const { port, clock, events, record } = setup(
      { platform: 'mobile', refreshTokenStore: store },
      { '/v1/auth/refresh': () => (refused ? Response.json({ error: 'refresh_token_reused' }, { status: 401 }) : tokens(1, 'rotated-1')) },
    );
    record();
    await port.session();
    await flush();
    refused = true;
    store.failClear = true;
    clock.now = START + TTL_S * 1000;
    assert.equal(await port.getAccessToken(), null);
    assert.deepEqual(events.at(-1), ['SIGNED_OUT', null]);
    assert.equal(await port.session(), null);
  });

  it('lets an exchange finish when the startup load signs out an empty keychain meanwhile', async () => {
    const store = new MemoryStore();
    const reading = deferred<string | null>();
    store.get = () => reading.promise;
    const gate = deferred<Response>();
    const { port, events, record } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/exchange': () => gate.promise });
    record();
    await flush();
    const exchanging = port.exchangeCode('exchange-code', 'v'.repeat(43));
    await flush();
    reading.resolve(null);
    await flush();
    gate.resolve(tokens(100, 'first-refresh'));
    const session = await exchanging;
    assert.equal(session.accessToken, 'access-100');
    assert.equal(store.token, 'first-refresh');
    assert.deepEqual(events.at(-1), ['SIGNED_IN', session]);
  });

  for (const action of ['completion', 'signOut', 'close'] as const) {
    it(`handles a stale refresh during a pending login followed by ${action}`, async () => {
      const store = new MemoryStore('stored');
      const requested = deferred<void>();
      const response = deferred<Response>();
      const writing = deferred<void>();
      const finish = deferred<void>();
      const { port } = setup({ platform: 'mobile', refreshTokenStore: store }, {
        '/v1/auth/refresh': () => {
          requested.resolve();
          return response.promise;
        },
      });
      store.set = async token => {
        writing.resolve();
        await finish.promise;
        store.token = token;
      };
      const refresh = port.session();
      await requested.promise;
      const login = port.exchangeCode('exchange-code', 'v'.repeat(43));
      await writing.promise;
      const logout = action === 'signOut' ? port.signOut() : null;
      if (action === 'close') port.close();
      response.resolve(Response.json({ error: 'invalid_refresh_token' }, { status: 401 }));
      const result = await refresh.catch((error: unknown) => error);
      finish.resolve();
      if (action === 'completion') {
        assert.equal((await login).accessToken, 'access-100');
        assert.equal(store.token, 'first-refresh');
        assert.ok(result instanceof CfAuthError);
        assert.equal(result.status, 409);
        assert.equal(result.code, 'superseded');
      } else {
        await assert.rejects(login, { status: 409, code: 'superseded' });
        await logout;
        assert.equal(result, null);
        if (action === 'signOut') assert.equal(store.token, null);
      }
    });
  }

  it('never stores the refresh token of an exchange that close() or signOut() overtook', async () => {
    for (const overtake of ['close', 'signOut'] as const) {
      const store = new MemoryStore();
      const gate = deferred<Response>();
      const { port, events, record } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/exchange': () => gate.promise });
      record();
      await flush();
      const exchanging = port.exchangeCode('exchange-code', 'v'.repeat(43));
      await flush();
      if (overtake === 'close') port.close();
      else await port.signOut();
      gate.resolve(tokens(100, 'first-refresh'));
      await assert.rejects(exchanging, (error: unknown) => error instanceof CfAuthError && error.code === 'superseded');
      assert.equal(store.writes.includes('first-refresh'), false);
      assert.equal(store.token, null);
      assert.equal(events.some(([event]) => event === 'SIGNED_IN'), false);
      if (overtake === 'signOut') assert.equal(await port.session(), null);
    }
  });
});

describe('a refresh the server does not answer in time', () => {
  const isTimeout = (error: unknown) => error instanceof CfAuthError && error.code === 'timeout';
  const never = () => new Promise<Response>(() => {});

  for (const platform of ['web', 'mobile'] as const) {
    const options = (store: MemoryStore) => ({ platform, ...(platform === 'mobile' ? { refreshTokenStore: store } : {}) });

    it(`stops every ${platform} caller at the limit, keeps the session and lets another try open it`, async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      const store = new MemoryStore('T1');
      let reply: () => Reply = never;
      const { port, calls, clock, events, record } = setup(options(store), { '/v1/auth/refresh': () => reply() });
      record();
      const waiting = Promise.allSettled([port.session(), port.getAccessToken(), port.verifiedUserId()]);
      await flush();
      mock.timers.tick(CF_AUTH_TIMEOUT_MS);
      for (const result of await waiting) assert.ok(result.status === 'rejected' && isTimeout(result.reason));
      assert.equal(store.token, 'T1');
      assert.equal(events.some(([event]) => event === 'SIGNED_OUT'), false);

      reply = () => tokens(2, platform === 'mobile' ? 'T2' : undefined);
      clock.now += CF_AUTH_TIMEOUT_MS;
      assert.equal((await port.retry())?.accessToken, 'access-2');
      assert.equal(calls.length, 2);
    });

    it(`signs the ${platform} in by itself when the answer lands after the limit`, async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      const store = new MemoryStore('T1');
      const slow = deferred<Response>();
      const { port, calls, events, record } = setup(options(store), { '/v1/auth/refresh': () => slow.promise });
      record();
      const first = assert.rejects(port.session(), isTimeout);
      await flush();
      mock.timers.tick(CF_AUTH_TIMEOUT_MS);
      await first;
      await flush();
      slow.resolve(tokens(1, platform === 'mobile' ? 'T2' : undefined));
      await flush();
      assert.deepEqual(events.map(([event, session]) => [event, session?.userId ?? null]), [['INITIAL_SESSION', null], ['TOKEN_REFRESHED', USER]]);
      assert.equal(await port.getAccessToken(), 'access-1');
      assert.equal(calls.length, 1);
      if (platform === 'mobile') assert.equal(store.token, 'T2');
    });
  }

  it('stops at the limit when the answer starts and its body never ends', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { port } = setup({}, { '/v1/auth/refresh': () => new Response(new ReadableStream({}), { headers: { 'content-type': 'application/json' } }) });
    const waiting = assert.rejects(port.session(), isTimeout);
    await flush();
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    await waiting;
  });

  async function stuckThenRetried(platform: 'web' | 'mobile' = 'mobile') {
    mock.timers.enable({ apis: ['setTimeout'] });
    const replies = Array.from({ length: 5 }, () => deferred<Response>());
    const signals: Array<AbortSignal | null | undefined> = [];
    const store = new MemoryStore('T1');
    const world = setup({
      platform,
      ...(platform === 'mobile' ? { refreshTokenStore: store } : {}),
      now: () => time.now,
      fetch: async (_input, init) => untilAborted(replies[signals.push(init?.signal) - 1].promise, init?.signal),
    });
    world.record();
    const first = assert.rejects(world.port.session(), isTimeout);
    await flush();
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    await first;
    await flush();
    return { ...world, replies, signals, store };
  }
  const time = { now: START };
  const refused = () => Response.json({ error: 'refresh_token_reused' }, { status: 401 });

  it('waits for the pending renewal instead of cancelling it when something else asks for the token', async () => {
    const { port, replies, signals } = await stuckThenRetried();
    time.now += CF_AUTH_TIMEOUT_MS;
    const asked = [port.getAccessToken(), port.session()];
    await flush();
    assert.equal(signals.length, 1);
    assert.equal(signals[0]?.aborted, false);
    replies[0].resolve(tokens(1, 'T2'));
    await Promise.all(asked);
    assert.equal(await port.getAccessToken(), 'access-1');
  });

  it('gives up on a renewal without an answer and asks again on the next call', async () => {
    const { port, replies, signals } = await stuckThenRetried();
    time.now += CF_AUTH_ABANDON_MS;
    const asked = port.getAccessToken();
    await flush();
    assert.equal(signals.length, 2);
    replies[1].resolve(tokens(2, 'T2'));
    assert.equal(await asked, 'access-2');
  });

  for (const winner of [0, 1]) {
    it(`takes whichever answer comes first after a retry, here the ${winner ? 'new' : 'old'} request, and cancels the other`, async () => {
      const { port, replies, signals, store, events } = await stuckThenRetried();
      time.now += CF_AUTH_TIMEOUT_MS;
      const retried = port.retry();
      void retried.catch(() => null);
      await flush();
      assert.equal(signals.length, 2);
      assert.deepEqual(signals.map(signal => signal?.aborted), [false, false]);
      replies[winner].resolve(tokens(winner, 'T2'));
      await flush();
      assert.equal(await port.getAccessToken(), `access-${winner}`);
      assert.equal(signals[1 - winner]?.aborted, true);
      replies[1 - winner].resolve(refused());
      await flush();
      assert.equal(await port.getAccessToken(), `access-${winner}`);
      assert.equal(store.token, 'T2');
      assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION', 'TOKEN_REFRESHED']);
    });
  }

  it('lets the newest request decide when the older one is refused first', async () => {
    const { port, replies, events } = await stuckThenRetried();
    time.now += CF_AUTH_TIMEOUT_MS;
    const retried = port.retry();
    await flush();
    replies[0].resolve(refused());
    await flush();
    assert.equal(events.some(([event]) => event === 'SIGNED_OUT'), false);
    replies[1].resolve(tokens(2, 'T2'));
    assert.equal((await retried)?.accessToken, 'access-2');
  });

  it('opens the account of a member who keeps retrying a server slower than the limit', async () => {
    const { port, replies, signals } = await stuckThenRetried('web');
    for (const retried of [2, 3]) {
      time.now += CF_AUTH_TIMEOUT_MS;
      const again = assert.rejects(port.retry(), isTimeout);
      await flush();
      assert.equal(signals.length, retried);
      mock.timers.tick(CF_AUTH_TIMEOUT_MS);
      await again;
    }
    assert.deepEqual(signals.map(signal => signal?.aborted), [false, false, false]);
    replies[0].resolve(tokens(0));
    await flush();
    assert.equal(await port.getAccessToken(), 'access-0');
    assert.deepEqual(signals.map(signal => signal?.aborted), [false, true, true]);
  });

  it('gives the caller of a losing renewal the answer of the winner while the app saves the token', async () => {
    const { port, replies, store } = await stuckThenRetried();
    const saved = deferred<void>();
    const set = store.set.bind(store);
    store.set = async token => {
      await saved.promise;
      await set(token);
    };
    time.now += CF_AUTH_TIMEOUT_MS;
    const retried = port.retry();
    await flush();
    replies[0].resolve(tokens(1, 'T2'));
    await flush();
    saved.resolve();
    assert.equal((await retried)?.accessToken, 'access-1');
  });

  it('gives the winner to a caller whose own reply was cut while its body was arriving', async () => {
    const { port, replies, signals, store } = await stuckThenRetried();
    const saved = deferred<void>();
    store.set = () => saved.promise;
    time.now += CF_AUTH_TIMEOUT_MS;
    const retried = port.retry();
    await flush();
    const cut = new Response(null, { status: 200 });
    cut.json = () => untilAborted(new Promise(() => {}), signals[1]);
    replies[1].resolve(cut);
    await flush();
    replies[0].resolve(tokens(1, 'T2'));
    await flush();
    saved.resolve();
    assert.equal((await retried)?.accessToken, 'access-1');
  });

  it('keeps the session when a renewal is given up while a refused access token waits for it', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const clock = { now: START };
    const replies = [deferred<Response>(), deferred<Response>()];
    const me = [deferred<Response>(), deferred<Response>()];
    let renewals = -1;
    let checks = 0;
    const store = new MemoryStore('T1');
    const { port, events, record } = setup({
      platform: 'mobile',
      refreshTokenStore: store,
      now: () => clock.now,
      fetch: async (input, init) => {
        if (String(input).endsWith('/me')) return me[checks++].promise;
        renewals += 1;
        return renewals === 0 ? tokens(0, 'T1') : untilAborted(replies[renewals - 1].promise, init?.signal);
      },
    });
    record();
    await port.session();
    clock.now += TTL_S * 1000 - 25_000;
    const verified = port.verifiedUserId().catch((error: unknown) => error);
    await flush();
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    await flush();
    clock.now += 27_000;
    me[0].resolve(Response.json({ error: 'unauthorized' }, { status: 401 }));
    me[1].resolve(Response.json({ error: 'unauthorized' }, { status: 401 }));
    await flush();
    clock.now += 4_000;
    void port.getAccessToken().catch(() => null);
    await flush();
    assert.equal(renewals, 2);
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    assert.ok((await verified) instanceof CfAuthError);
    assert.equal(store.token, 'T1');
    assert.equal(events.some(([event]) => event === 'SIGNED_OUT'), false);
  });

  it('keeps the saved session when the refused access token could not be renewed because the screen closed', async () => {
    const me = deferred<Response>();
    const store = new MemoryStore('T1');
    const { port } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/refresh': () => tokens(1), '/v1/auth/me': () => me.promise });
    await port.session();
    const verified = port.verifiedUserId();
    await flush();
    port.close();
    me.resolve(Response.json({ error: 'unauthorized' }, { status: 401 }));
    await assert.rejects(verified, { status: 409, code: 'superseded' });
    assert.equal(store.token, 'T1');
  });

  it('asks again on a retry even when the device clock went back', async () => {
    const { port, replies, signals } = await stuckThenRetried('web');
    time.now -= 60 * 60_000;
    const retried = port.retry();
    await flush();
    assert.equal(signals.length, 2);
    replies[1].resolve(tokens(2));
    assert.equal((await retried)?.accessToken, 'access-2');
    time.now = START;
  });

  it('asks once when several watchers retry on the same wake', async () => {
    const { port, replies, signals } = await stuckThenRetried('web');
    time.now += CF_AUTH_TIMEOUT_MS;
    const retried = [port.retry(), port.retry(), port.retry()];
    await flush();
    assert.equal(signals.length, 2);
    replies[1].resolve(tokens(2));
    assert.deepEqual((await Promise.all(retried)).map(session => session?.accessToken), ['access-2', 'access-2', 'access-2']);
  });

  it('cancels the pending renewal when the member signs in, so its late cookie cannot replace the new one', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let signal: AbortSignal | null | undefined;
    const { port } = setup({
      fetch: (input, init) => {
        if (!String(input).endsWith('/refresh')) return Promise.resolve(tokens(7));
        signal = init?.signal;
        return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal?.reason)));
      },
    });
    const waiting = port.session();
    await flush();
    await port.verifyEmailCode('ana@example.com', '12345678');
    assert.equal(signal?.aborted, true);
    assert.equal((await waiting)?.accessToken, 'access-7');
  });

  it('cancels the pending renewal when the member signs out, so its late answer cannot reopen the session', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let signal: AbortSignal | null | undefined;
    const { port } = setup({
      fetch: (input, init) => {
        if (!String(input).endsWith('/refresh')) return Promise.resolve(new Response(null, { status: 204 }));
        signal = init?.signal;
        return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal?.reason)));
      },
    });
    const waiting = port.session();
    await flush();
    await port.signOut();
    assert.equal(signal?.aborted, true);
    assert.equal(await waiting, null);
    assert.equal(await port.session(), null);
  });

  it('announces the sign-out when the server refuses the session after the limit', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const slow = deferred<Response>();
    const store = new MemoryStore('T1');
    const { port, events, record } = setup({ platform: 'mobile', refreshTokenStore: store }, { '/v1/auth/refresh': () => slow.promise });
    record();
    const first = assert.rejects(port.session(), isTimeout);
    await flush();
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    await first;
    await flush();
    slow.resolve(Response.json({ error: 'invalid_grant' }, { status: 401 }));
    await flush();
    assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION', 'SIGNED_OUT']);
    assert.equal(store.token, null);
  });

  it('keeps using the live access token while its early renewal hangs', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let hang = false;
    const { port, clock } = setup({}, { '/v1/auth/refresh': () => (hang ? never() : tokens(1)) });
    await port.session();
    hang = true;
    clock.now += TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS;
    const token = port.getAccessToken();
    await flush();
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    assert.equal(await token, 'access-1');
  });

  it('leaves no pending timer once the refresh answers', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { port, events, record } = setup();
    record();
    assert.equal(await port.getAccessToken(), 'access-1');
    mock.timers.tick(CF_AUTH_TIMEOUT_MS * 2);
    await flush();
    assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION']);
    assert.equal(await port.getAccessToken(), 'access-1');
  });
});

describe('a server that never answers', () => {
  const CODE = '04251783';
  const hung = (path: string, options: Partial<CfAuthOptions> = {}) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const late = deferred<Response>();
    const signals: Array<AbortSignal | null | undefined> = [];
    const world = setup({
      ...options,
      fetch: async (input, init) => {
        const { pathname } = new URL(String(input));
        if (pathname === '/v1/auth/refresh') return tokens(1, options.platform === 'mobile' ? 'T2' : undefined);
        assert.equal(pathname, path);
        signals.push(init?.signal);
        return untilAborted(late.promise, init?.signal);
      },
    });
    return { ...world, late, signals };
  };
  const after = async (ms: number) => {
    await flush();
    mock.timers.tick(ms);
    await flush();
  };
  const app = (store: RefreshTokenStore) => ({ platform: 'mobile' as const, refreshTokenStore: store });
  const outcome = (answer: Promise<unknown>) => {
    const seen: { value: unknown } = { value: 'still waiting' };
    answer.then(
      () => (seen.value = 'answered'),
      (error: unknown) => (seen.value = error instanceof CfAuthError ? error.code : error),
    );
    return seen;
  };

  it('stops the identity check at the limit and keeps the session', async () => {
    const { port, signals } = hung('/v1/auth/me');
    await port.session();
    const checked = outcome(port.verifiedUserId());
    await after(CF_AUTH_TIMEOUT_MS);
    assert.equal(checked.value, 'timeout');
    assert.equal(signals[0]?.aborted, true);
    assert.equal(await port.getAccessToken(), 'access-1');
  });

  for (const [name, path, start] of [
    ['the Google sign-in', '/v1/auth/exchange', (port: CfAuthPort) => port.exchangeCode('code', 'verifier')],
    ['the email code', '/v1/auth/email/verify', (port: CfAuthPort) => port.verifyEmailCode('ana@example.com', CODE)],
  ] as const) {
    it(`gives up on ${name} at the limit, and its late answer opens nothing`, async () => {
      const store = new MemoryStore();
      const { port, late, signals, events, record } = hung(path, app(store));
      record();
      const signedIn = outcome(start(port));
      await after(CF_AUTH_SIGN_IN_MS);
      assert.equal(signedIn.value, 'timeout');
      assert.equal(signals[0]?.aborted, true);
      late.resolve(tokens(9, 'late-refresh'));
      await flush();
      assert.equal(store.token, null);
      assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION']);
    });
  }

  it('stops asking for the email code and for the ways to sign in at the limit', async () => {
    const start = hung('/v1/auth/email/start');
    const asked = outcome(start.port.startEmailCode('ana@example.com'));
    await after(CF_AUTH_SIGN_IN_MS);
    assert.equal(asked.value, 'timeout');
    mock.timers.reset();
    const methods = hung('/v1/auth/methods');
    const offered = outcome(methods.port.emailCodeAvailable());
    await after(CF_AUTH_TIMEOUT_MS);
    assert.equal(offered.value, 'timeout');
  });

  for (const platform of ['web', 'mobile'] as const) {
    it(`signs the ${platform} out on the device at the limit and says the server did not confirm`, async () => {
      const store = new MemoryStore('T1');
      const { port, events, record } = hung('/v1/auth/logout', platform === 'mobile' ? app(store) : {});
      await port.session();
      record();
      await flush();
      const left = outcome(port.signOut());
      await after(CF_AUTH_SIGN_OUT_MS);
      assert.equal(left.value, 'sign_out_unconfirmed');
      assert.deepEqual(events.at(-1), ['SIGNED_OUT', null]);
      assert.equal(await port.getAccessToken(), null);
      if (platform === 'mobile') assert.equal(store.token, null);
    });
  }

  it('stops ending the other sessions at the limit and keeps this one', async () => {
    const { port } = hung('/v1/auth/logout');
    await port.session();
    const ended = outcome(port.signOut('others'));
    await after(CF_AUTH_TIMEOUT_MS);
    assert.equal(ended.value, 'timeout');
    assert.equal(await port.getAccessToken(), 'access-1');
  });
});

describe('an open account whose renewal fails', () => {
  const opened = async (platform: 'web' | 'mobile' = 'web') => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let reply: () => Reply = () => tokens(1, platform === 'mobile' ? 'T2' : undefined);
    const world = setup({ platform, ...(platform === 'mobile' ? { refreshTokenStore: new MemoryStore('T1') } : {}) }, { '/v1/auth/refresh': () => reply() });
    const failures: unknown[] = [];
    world.port.onUnavailable(error => failures.push(error instanceof CfAuthError ? error.code : error));
    world.record();
    await world.port.session();
    await flush();
    const pass = async (ms: number) => {
      world.clock.now += ms;
      mock.timers.tick(ms);
      await flush();
    };
    return { ...world, failures, pass, answer: (next: () => Reply) => void (reply = next) };
  };
  const down = () => Response.json({ error: 'down' }, { status: 503 });

  it('says so only when no usable token is left', async () => {
    const { failures, pass, answer } = await opened();
    answer(down);
    await pass(TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS);
    assert.deepEqual(failures, []);
    for (let turn = 0; turn < 6; turn += 1) await pass(CF_AUTH_RETRY_MS);
    assert.deepEqual(failures, ['down']);
  });

  it('keeps trying by itself and announces the session when the server is back', async () => {
    const { failures, pass, answer, events, port } = await opened('mobile');
    answer(down);
    await pass(TTL_S * 1000 - CF_AUTH_REFRESH_MARGIN_MS);
    for (let turn = 0; turn < 6; turn += 1) await pass(CF_AUTH_RETRY_MS);
    assert.equal(failures.length, 1);
    answer(() => tokens(2, 'T3'));
    await pass(CF_AUTH_ABANDON_MS);
    assert.deepEqual(events.map(([event]) => event), ['INITIAL_SESSION', 'TOKEN_REFRESHED']);
    assert.equal(await port.getAccessToken(), 'access-2');
  });

  it('says so when the renewal hangs, and stops telling whoever left', async () => {
    const { port, clock, failures, answer } = await opened();
    const seen: unknown[] = [];
    port.onUnavailable(error => seen.push(error))();
    answer(() => new Promise<Response>(() => {}));
    clock.now += TTL_S * 1000;
    const asked = assert.rejects(port.getAccessToken(), { code: 'timeout' });
    await flush();
    mock.timers.tick(CF_AUTH_TIMEOUT_MS);
    await asked;
    assert.deepEqual([failures, seen], [['timeout'], []]);
  });
});

describe('the renewal code', () => {
  type Broken = { reads?: boolean; writes?: boolean };
  const start = (platform: 'web' | 'mobile', reply: (body: Record<string, unknown>) => Reply, broken: Broken = {}) => {
    const shared = { codes: null as string | null, created: 0 };
    const store = new MemoryStore('T1');
    const open = () =>
      setup(
        {
          platform,
          ...(platform === 'mobile' ? { refreshTokenStore: store } : {}),
          renewalCodes: {
            create: () => `code-${(shared.created += 1)}`,
            async update(change) {
              if (broken.reads) throw new Error('locked');
              const next = change(shared.codes) ?? shared.codes;
              if (broken.writes) throw new Error('full');
              shared.codes = next;
            },
          },
        },
        { '/v1/auth/refresh': call => reply(call.body) },
      );
    return { ...open(), open, shared, store };
  };
  const sent = (calls: Call[]) => calls.filter(({ path }) => path === '/v1/auth/refresh').map(({ body }) => body.renewal_code);
  const down = () => Response.json({ error: 'down' }, { status: 503 });
  const rotatedTokens = async (n: number) => Response.json({ ...((await tokens(n).json()) as object), rotated: true });

  it('is saved before the request leaves and repeated by the next start of the app', async () => {
    let savedAtRequest: string | null = null;
    const world = start('mobile', () => {
      savedAtRequest = world.shared.codes;
      return down();
    });
    await assert.rejects(world.port.session());
    assert.match(savedAtRequest ?? '', /^code-1$/);
    const again = world.open();
    await assert.rejects(again.port.session());
    assert.deepEqual([...sent(world.calls), ...sent(again.calls)], ['code-1', 'code-1']);
  });

  for (const platform of ['web', 'mobile'] as const) {
    it(`changes on the ${platform} only after a new refresh token arrived`, async () => {
      let n = 0;
      const { port, calls } = start(platform, () => {
        n += 1;
        if (n === 1) return tokens(n);
        return platform === 'web' ? rotatedTokens(n) : tokens(n, `T${n}`);
      });
      for (let turn = 0; turn < 3; turn += 1) await port.getAccessToken({ forceRefresh: true });
      assert.deepEqual(sent(calls), ['code-1', 'code-1', 'code-2']);
    });
  }

  it('stays the same while the app cannot save the new token', async () => {
    const { port, calls, store } = start('mobile', () => tokens(1, 'T2'));
    store.set = async () => {
      throw new Error('locked');
    };
    for (let turn = 0; turn < 2; turn += 1) await port.getAccessToken({ forceRefresh: true });
    assert.deepEqual(sent(calls), ['code-1', 'code-1']);
  });

  it('does not change between tries when the device cannot write it', async () => {
    const { port, calls, shared } = start('web', down, { writes: true });
    shared.codes = '';
    for (let turn = 0; turn < 3; turn += 1) await assert.rejects(port.session());
    assert.deepEqual(sent(calls), ['code-1', 'code-1', 'code-1']);
  });

  for (const platform of ['web', 'mobile'] as const) {
    it(`is not made up on the ${platform} while the device cannot read it`, async () => {
      const broken: Broken = { reads: true };
      const { port, calls, shared, store } = start(platform, () => (platform === 'web' ? rotatedTokens(1) : tokens(1, 'T2')), broken);
      shared.codes = 'code-0';
      await assert.rejects(port.session(), { status: 0, code: 'renewal_code_unavailable' });
      assert.deepEqual([calls.length, store.token, shared.codes], [0, 'T1', 'code-0']);
      broken.reads = false;
      assert.ok(await port.session());
      assert.deepEqual(sent(calls), ['code-0']);
    });
  }

  it('is known to the app after the first read, so a locked device later does not stop the renewal', async () => {
    const broken: Broken = {};
    let n = 0;
    const { port, calls } = start('mobile', () => tokens((n += 1), `T${n + 1}`), broken);
    await port.session();
    broken.reads = true;
    for (let turn = 0; turn < 2; turn += 1) assert.ok(await port.getAccessToken({ forceRefresh: true }));
    assert.deepEqual(sent(calls), ['code-1', 'code-2', 'code-3']);
  });

  it('is not made up by a read that answers after the limit', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const read = deferred<void>();
    let stored: string | null = null;
    const { port, calls } = setup({
      renewalCodes: {
        create: () => 'code-1',
        async update(change) {
          await read.promise;
          stored = change(stored) ?? stored;
        },
      },
    });
    const refused = assert.rejects(port.session(), { code: 'renewal_code_unavailable' });
    await flush();
    mock.timers.tick(CF_AUTH_DEVICE_MS);
    await refused;
    read.resolve();
    await flush();
    assert.deepEqual([stored, calls.length], [null, 0]);
    assert.ok(await port.session());
    assert.deepEqual(sent(calls), ['code-1']);
  });

  it('is read again on the web for each renewal, because another tab may have changed it', async () => {
    const broken: Broken = {};
    const { port, calls } = start('web', () => rotatedTokens(1), broken);
    await port.session();
    broken.reads = true;
    await assert.rejects(port.getAccessToken({ forceRefresh: true }), { code: 'renewal_code_unavailable' });
    assert.equal(calls.length, 1);
  });

  it('is not erased when it is already the code of another tab', async () => {
    const world = start('web', () => {
      world.shared.codes = 'code-of-the-other-tab';
      return rotatedTokens(1);
    });
    await world.port.session();
    await flush();
    assert.equal(world.shared.codes, 'code-of-the-other-tab');
  });

  it('is erased by a new sign-in', async () => {
    const { port, shared } = start('mobile', down);
    await assert.rejects(port.session());
    assert.equal(shared.codes, 'code-1');
    await port.exchangeCode('code', 'verifier');
    await flush();
    assert.equal(shared.codes, '');
  });

  it('does not hold the renewal or the sign-out when the device never answers', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { port, calls } = setup({ renewalCodes: { create: () => 'code-1', update: () => new Promise(() => undefined) } });
    for (let turn = 0; turn < 2; turn += 1) {
      const refused = assert.rejects(port.session(), { code: 'renewal_code_unavailable' });
      await flush();
      mock.timers.tick(CF_AUTH_DEVICE_MS);
      await refused;
    }
    const signedOut = port.signOut();
    await flush();
    mock.timers.tick(CF_AUTH_DEVICE_MS);
    await flush();
    assert.equal(calls.at(-1)?.path, '/v1/auth/logout');
    await signedOut;
  });

  for (const slow of [false, true]) {
    it(`in the app is the one it sent last, not an older one the device kept through a ${slow ? 'slow' : 'failed'} write`, async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      const store = new MemoryStore('T1');
      let stored = '';
      let locked = false;
      let created = 0;
      let n = 0;
      let lost = false;
      const { port, calls } = setup(
        {
          platform: 'mobile',
          refreshTokenStore: store,
          renewalCodes: {
            create: () => `code-${(created += 1)}`,
            async update(change) {
              if (locked) return slow ? new Promise(() => undefined) : Promise.reject(new Error('locked'));
              stored = change(stored) ?? stored;
            },
          },
        },
        {
          '/v1/auth/refresh': () => {
            locked = true;
            if (lost) throw new TypeError('reset');
            return tokens((n += 1), `T${n + 1}`);
          },
        },
      );
      const renew = async () => {
        const answer = port.getAccessToken({ forceRefresh: true }).catch(() => null);
        for (let step = 0; step < 3; step += 1) {
          await flush();
          mock.timers.tick(CF_AUTH_DEVICE_MS);
        }
        await answer;
      };
      await renew();
      assert.equal(stored, 'code-1');
      lost = true;
      await renew();
      locked = false;
      await renew();
      assert.deepEqual(sent(calls), ['code-1', 'code-2', 'code-2']);
    });
  }

  it('is not needed to renew a session opened while the device could not read it', async () => {
    const store = new FlakyStore();
    store.failGet = store.failWrite = true;
    const { port, calls, clock } = setup({ platform: 'mobile', refreshTokenStore: store, renewalCodes: { create: () => 'code-1', update: async () => Promise.reject(new Error('locked')) } });
    await port.exchangeCode('code', 'verifier');
    await flush();
    clock.now += TTL_S * 1000 + 1;
    assert.equal(await port.getAccessToken(), 'access-1');
    assert.deepEqual(sent(calls), ['code-1']);
  });

  it('is repeated from memory when the browser stops reading it', async () => {
    let readable = true;
    let stored: string | null = null;
    const { port, calls } = setup(
      { renewalCodes: { create: () => (stored ? 'code-2' : 'code-1'), update: async change => void (stored = change(readable ? stored : null) ?? stored) } },
      { '/v1/auth/refresh': down },
    );
    await assert.rejects(port.session());
    readable = false;
    await assert.rejects(port.session());
    assert.deepEqual(sent(calls), ['code-1', 'code-1']);
  });

  it('is the one another tab saved, even after this tab failed to save its own', async () => {
    const broken: Broken = { writes: true };
    const { port, calls, shared } = start('web', down, broken);
    await assert.rejects(port.session());
    broken.writes = false;
    shared.codes = 'code-of-the-other-tab';
    await assert.rejects(port.session());
    assert.deepEqual(sent(calls), ['code-1', 'code-of-the-other-tab']);
  });

  it('goes with the sign-out and does not stay for the next session', async () => {
    let n = 0;
    const { port, calls, shared } = start('web', () => ((n += 1) === 1 ? rotatedTokens(n) : down()));
    await port.session();
    await assert.rejects(port.getAccessToken({ forceRefresh: true }));
    await port.signOut();
    const { body } = calls.at(-1)!;
    assert.deepEqual(body, { scope: 'current', renewal_code: 'code-2' });
    assert.equal(shared.codes, '');
  });

  it('does not stay after the server refuses the session', async () => {
    const { port, shared } = start('web', () => Response.json({ error: 'invalid_grant' }, { status: 401 }));
    assert.equal(await port.session(), null);
    await flush();
    assert.equal(shared.codes, '');
  });
});

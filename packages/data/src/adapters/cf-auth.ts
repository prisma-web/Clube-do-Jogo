import type { AuthChangeEvent, AuthPort, AuthSession, SignOutScope } from '../port';

export const CF_AUTH_REFRESH_MARGIN_MS = 60_000;

export interface RefreshTokenStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

export type CfAuthPlatform = 'web' | 'mobile';

export interface CfAuthOptions {
  baseUrl: string;
  platform: CfAuthPlatform;
  refreshTokenStore?: RefreshTokenStore;
  fetch?: typeof fetch;
  now?: () => number;
  refreshMarginMs?: number;
}

export type GoogleStartOptions =
  | { platform: 'web'; next?: string }
  | { platform: 'mobile'; redirectUri: string; codeChallenge: string; next?: string };

export interface AccessTokenOptions {
  forceRefresh?: boolean;
}

export interface CfAuthPort extends AuthPort {
  googleStartUrl(options: GoogleStartOptions): string;
  exchangeCode(code: string, codeVerifier: string): Promise<AuthSession>;
  getAccessToken(options?: AccessTokenOptions): Promise<string | null>;
  close(): void;
}

export class CfAuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`cf-api auth ${status}: ${code}`);
    this.name = 'CfAuthError';
  }
}

type Listener = (event: AuthChangeEvent, session: AuthSession | null) => void;
type Subscriber = { listener: Listener; ready: boolean };
type TokenBody = { session: AuthSession; refreshToken: string | null };

const SERVER_SCOPES: Readonly<Record<SignOutScope, 'current' | 'all' | 'others'>> = { local: 'current', global: 'all', others: 'others' };

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `http_${response.status}`;
}

function tokenBody(raw: unknown, now: number): TokenBody {
  const body = (raw ?? {}) as { access_token?: unknown; expires_in?: unknown; refresh_token?: unknown; user?: { id?: unknown; email?: unknown } };
  const userId = body.user?.id;
  if (typeof body.access_token !== 'string' || !body.access_token || typeof userId !== 'string' || typeof body.expires_in !== 'number') {
    throw new CfAuthError(502, 'invalid_response');
  }
  const email = typeof body.user?.email === 'string' ? body.user.email : null;
  return {
    session: {
      userId,
      accessToken: body.access_token,
      expiresAt: Math.floor(now / 1000) + body.expires_in,
      ...(email ? { email } : {}),
    },
    refreshToken: typeof body.refresh_token === 'string' && body.refresh_token ? body.refresh_token : null,
  };
}

export function createCfAuthPort(options: CfAuthOptions): CfAuthPort {
  const request = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const now = options.now ?? Date.now;
  const margin = options.refreshMarginMs ?? CF_AUTH_REFRESH_MARGIN_MS;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const mobile = options.platform === 'mobile';
  const store = options.refreshTokenStore;
  if (mobile && !store) throw new Error('createCfAuthPort: the app needs a refreshTokenStore');

  const subscribers = new Set<Subscriber>();
  let current: AuthSession | null = null;
  let loaded = false;
  let signedOut = false;
  let closed = false;
  let epoch = 0;
  let inflight: { epoch: number; promise: Promise<AuthSession | null> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let storeQueue: Promise<unknown> = Promise.resolve();

  const withStore = <T>(task: (target: RefreshTokenStore) => Promise<T>): Promise<T | null> => {
    if (!store) return Promise.resolve(null);
    const run = storeQueue.then(() => task(store));
    storeQueue = run.catch(() => undefined);
    return run;
  };

  const emit = (event: AuthChangeEvent, session: AuthSession | null) => {
    for (const subscriber of [...subscribers]) {
      if (subscriber.ready && subscribers.has(subscriber)) subscriber.listener(event, session);
    }
  };

  const expiring = (session: AuthSession) => session.expiresAt === null || session.expiresAt * 1000 - now() <= margin;
  const expired = (session: AuthSession) => session.expiresAt !== null && session.expiresAt * 1000 <= now();

  const clearTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  const schedule = (session: AuthSession) => {
    clearTimer();
    if (closed || session.expiresAt === null) return;
    timer = setTimeout(() => {
      timer = undefined;
      void ensureFresh(false).catch(() => undefined);
    }, Math.max(0, session.expiresAt * 1000 - now() - margin));
  };

  const commit = (session: AuthSession, event: AuthChangeEvent | null) => {
    current = session;
    schedule(session);
    if (event) emit(event, session);
  };

  const drop = async (announce: boolean) => {
    signedOut = true;
    epoch += 1;
    inflight = null;
    clearTimer();
    const previous = current;
    current = null;
    if (mobile) await withStore(target => target.clear());
    if (announce && previous) emit('SIGNED_OUT', null);
  };

  async function runRefresh(started: number, announce: boolean): Promise<AuthSession | null> {
    const stale = () => started !== epoch || closed;
    const refreshToken = mobile ? await withStore(target => target.get()) : null;
    if (stale()) return current;
    if (mobile && !refreshToken) {
      await drop(announce);
      return null;
    }
    const response = await request(`${baseUrl}/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      ...(mobile ? {} : { credentials: 'include' as const }),
    });
    if (stale()) return current;
    if (response.status === 401) {
      await drop(announce);
      return null;
    }
    if (!response.ok) throw new CfAuthError(response.status, await errorCode(response));
    const body = tokenBody(await response.json(), now());
    if (stale()) return current;
    if (mobile && body.refreshToken) {
      const rotated = body.refreshToken;
      await withStore(async target => {
        if (!stale()) await target.set(rotated);
      });
      if (stale()) return current;
    }
    const previous = current;
    commit(body.session, announce ? (previous?.userId === body.session.userId ? 'TOKEN_REFRESHED' : 'SIGNED_IN') : null);
    return body.session;
  }

  const refresh = (): Promise<AuthSession | null> => {
    if (inflight && inflight.epoch === epoch) return inflight.promise;
    const started = epoch;
    const promise: Promise<AuthSession | null> = runRefresh(started, loaded).finally(() => {
      if (inflight?.promise === promise) inflight = null;
    });
    inflight = { epoch: started, promise };
    return promise;
  };

  async function ensureFresh(force: boolean): Promise<AuthSession | null> {
    if (closed || signedOut) return current;
    if (!force && current && !expiring(current)) return current;
    try {
      return await refresh();
    } catch (error) {
      if (!force && current && !expired(current)) return current;
      throw error;
    } finally {
      loaded = true;
    }
  }

  const logout = (scope: 'current' | 'all' | 'others', refreshToken: string | null) =>
    request(`${baseUrl}/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(refreshToken ? { scope, refresh_token: refreshToken } : { scope }),
      ...(mobile ? {} : { credentials: 'include' as const }),
    });

  return {
    session: () => ensureFresh(false),

    async getAccessToken(tokenOptions = {}) {
      return (await ensureFresh(tokenOptions.forceRefresh === true))?.accessToken ?? null;
    },

    async verifiedUserId() {
      const token = (await ensureFresh(false))?.accessToken;
      if (!token) return null;
      const response = await request(`${baseUrl}/v1/auth/me`, { headers: { authorization: `Bearer ${token}` } });
      if (response.status === 401) {
        if (current?.accessToken === token) await drop(true);
        return null;
      }
      if (!response.ok) throw new CfAuthError(response.status, await errorCode(response));
      const body = (await response.json()) as { user_id?: unknown };
      if (typeof body.user_id !== 'string') throw new CfAuthError(502, 'invalid_response');
      return body.user_id;
    },

    onChange(listener) {
      const subscriber: Subscriber = { listener, ready: false };
      subscribers.add(subscriber);
      void ensureFresh(false)
        .catch(() => null)
        .then(() => {
          if (!subscribers.has(subscriber) || closed) return;
          subscriber.ready = true;
          listener('INITIAL_SESSION', current);
        });
      return () => {
        subscribers.delete(subscriber);
      };
    },

    async signOut(scope = 'local') {
      const serverScope = SERVER_SCOPES[scope];
      if (serverScope === 'others') {
        if (signedOut || closed) return;
        const refreshToken = mobile ? await withStore(target => target.get()) : null;
        if (mobile && !refreshToken) return;
        const response = await logout(serverScope, refreshToken);
        if (!response.ok) throw new CfAuthError(response.status, await errorCode(response));
        return;
      }
      signedOut = true;
      epoch += 1;
      inflight = null;
      clearTimer();
      current = null;
      const refreshToken = mobile
        ? await withStore(async target => {
            const token = await target.get();
            await target.clear();
            return token;
          })
        : null;
      let failure: unknown = null;
      if (!mobile || refreshToken) {
        try {
          const response = await logout(serverScope, refreshToken);
          if (!response.ok && response.status !== 401) failure = new CfAuthError(response.status, await errorCode(response));
        } catch (error) {
          failure = error;
        }
      }
      emit('SIGNED_OUT', null);
      if (failure) throw failure;
    },

    googleStartUrl(start) {
      const url = new URL(`${baseUrl}/v1/auth/google/start`);
      url.searchParams.set('platform', start.platform);
      if (start.next) url.searchParams.set('next', start.next);
      if (start.platform === 'mobile') {
        url.searchParams.set('redirect_uri', start.redirectUri);
        url.searchParams.set('code_challenge', start.codeChallenge);
      }
      return url.toString();
    },

    async exchangeCode(code, codeVerifier) {
      if (!mobile) throw new Error('exchangeCode is the app sign-in; the web signs in through the refresh cookie');
      const response = await request(`${baseUrl}/v1/auth/exchange`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: codeVerifier }),
      });
      if (!response.ok) throw new CfAuthError(response.status, await errorCode(response));
      const body = tokenBody(await response.json(), now());
      const refreshToken = body.refreshToken;
      if (!refreshToken) throw new CfAuthError(502, 'invalid_response');
      epoch += 1;
      inflight = null;
      const started = epoch;
      await withStore(async target => {
        if (started === epoch) await target.set(refreshToken);
      });
      if (started !== epoch || closed) throw new CfAuthError(409, 'superseded');
      signedOut = false;
      loaded = true;
      commit(body.session, 'SIGNED_IN');
      return body.session;
    },

    close() {
      closed = true;
      epoch += 1;
      inflight = null;
      clearTimer();
      subscribers.clear();
    },
  };
}

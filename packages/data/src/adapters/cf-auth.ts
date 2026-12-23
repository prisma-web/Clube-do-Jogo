import { cfGoogleStartUrl } from '@clube-do-jogo/domain';
import type { AuthChangeEvent, AuthPort, AuthSession, SignOutScope } from '../port';

export const CF_AUTH_REFRESH_MARGIN_MS = 60_000;
export const CF_AUTH_RETRY_MS = 10_000;
export const CF_AUTH_TIMEOUT_MS = 8_000;
export const CF_AUTH_SIGN_IN_MS = 15_000;
export const CF_AUTH_SIGN_OUT_MS = 5_000;
export const CF_AUTH_DEVICE_MS = 3_000;
export const CF_AUTH_ABANDON_MS = 30_000;
export const CF_AUTH_SAME_WAKE_MS = 250;

export interface RefreshTokenStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

export interface RenewalCodeStore {
  create(): string;
  update(change: (stored: string | null) => string | null): Promise<void>;
}

export type CfAuthPlatform = 'web' | 'mobile';

export interface CfAuthOptions {
  baseUrl: string;
  platform: CfAuthPlatform;
  refreshTokenStore?: RefreshTokenStore;
  renewalCodes?: RenewalCodeStore;
  fetch?: typeof fetch;
  now?: () => number;
  refreshMarginMs?: number;
}

export type GoogleStartOptions =
  | { platform: 'web'; next?: string }
  | { platform: 'mobile'; redirectUri: string; codeChallenge: string; next?: string };

export interface AccessTokenOptions {
  forceRefresh?: boolean;
  rejectedToken?: string;
}

export interface CfAuthPort extends AuthPort {
  googleStartUrl(options: GoogleStartOptions): string;
  exchangeCode(code: string, codeVerifier: string): Promise<AuthSession>;
  emailCodeAvailable(): Promise<boolean>;
  startEmailCode(email: string): Promise<void>;
  verifyEmailCode(email: string, code: string): Promise<AuthSession>;
  getAccessToken(options?: AccessTokenOptions): Promise<string | null>;
  retry(): Promise<AuthSession | null>;
  close(): void;
}

export class CfAuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(`cf-api auth ${status}: ${code}`);
    this.name = 'CfAuthError';
  }
}

type Listener = (event: AuthChangeEvent, session: AuthSession | null) => void;
type Subscriber = { listener: Listener; ready: boolean };
type Renewal = { epoch: number; startedAt: number; abort: AbortController; answer: Promise<AuthSession | null> };
type TokenBody = { session: AuthSession; refreshToken: string | null; rotated: boolean };

const codeField = (code: string) => (code ? { renewal_code: code } : {});

const SERVER_SCOPES: Readonly<Record<SignOutScope, 'current' | 'all' | 'others'>> = { local: 'current', global: 'all', others: 'others' };

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `http_${response.status}`;
}

async function refusal(response: Response): Promise<CfAuthError> {
  return new CfAuthError(response.status, await errorCode(response), Number(response.headers.get('retry-after')) || null);
}

function tokenBody(raw: unknown, now: number): TokenBody {
  const body = (raw ?? {}) as { access_token?: unknown; expires_in?: unknown; refresh_token?: unknown; rotated?: unknown; user?: { id?: unknown; email?: unknown } };
  const userId = body.user?.id;
  const expiresIn = body.expires_in;
  if (typeof body.access_token !== 'string' || !body.access_token || typeof userId !== 'string' || typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new CfAuthError(502, 'invalid_response');
  }
  const email = typeof body.user?.email === 'string' ? body.user.email : null;
  return {
    session: {
      userId,
      accessToken: body.access_token,
      expiresAt: Math.floor(now / 1000) + expiresIn,
      ...(email ? { email } : {}),
    },
    refreshToken: typeof body.refresh_token === 'string' && body.refresh_token ? body.refresh_token : null,
    rotated: body.rotated === true,
  };
}

async function withinLimit<T>(answer: Promise<T>, limitMs = CF_AUTH_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CfAuthError(0, 'timeout')), limitMs);
  });
  try {
    return await Promise.race([answer, limit]);
  } finally {
    clearTimeout(timer);
  }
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
  let resets = 0;
  let renewals: Renewal[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let storeQueue: Promise<unknown> = Promise.resolve();
  let memoryRefreshToken: string | null = null;
  let unsaved = false;
  let codeQueue: Promise<unknown> = Promise.resolve();
  let code = '';
  let codeKnown = false;
  let codeUnsaved = false;

  const changeCode = (change: (known: string) => string): Promise<string> => {
    const run = codeQueue.then(async () => {
      const target = options.renewalCodes;
      if (!target) return '';
      const remembered = (stored: string | null) => (mobile ? codeUnsaved : !stored && (codeUnsaved || stored === null));
      let changed: string | undefined;
      let late = false;
      const saved = target.update(stored => {
        if (late) return stored;
        changed = change(remembered(stored) ? code : (stored ?? ''));
        return changed;
      });
      const done = await withinLimit(saved, CF_AUTH_DEVICE_MS).then(
        () => true,
        () => false,
      );
      late = true;
      if (changed === undefined && !(mobile && codeKnown)) throw new CfAuthError(0, 'renewal_code_unavailable');
      code = changed ?? change(code);
      codeKnown = true;
      codeUnsaved = !done;
      return code;
    });
    codeQueue = run.catch(() => undefined);
    return run;
  };

  const pendingCode = () => changeCode(known => known || (options.renewalCodes?.create() ?? ''));
  const finishCode = (used: string) => void changeCode(known => (known === used ? '' : known)).catch(() => undefined);
  const takeCode = async () => {
    let taken = code;
    await changeCode(known => {
      taken = known;
      return '';
    }).catch(() => undefined);
    return taken;
  };

  const saveRemembered = async (target: RefreshTokenStore) => {
    const token = memoryRefreshToken;
    if (!unsaved || !token) return;
    try {
      await target.set(token);
      if (memoryRefreshToken === token) unsaved = false;
    } catch {
      return;
    }
  };

  const withStore = <T>(task: (target: RefreshTokenStore) => Promise<T>): Promise<T | null> => {
    if (!store) return Promise.resolve(null);
    const run = storeQueue.then(async () => {
      await saveRemembered(store);
      return task(store);
    });
    storeQueue = run.catch(() => undefined);
    return run;
  };

  const remember = async (token: string) => {
    memoryRefreshToken = token;
    unsaved = true;
    await withStore(async () => null);
  };

  const forget = () => {
    memoryRefreshToken = null;
    unsaved = false;
  };

  const readRefreshToken = async (): Promise<string | null> => {
    try {
      const stored = await withStore(target => target.get());
      return memoryRefreshToken ?? stored;
    } catch (error) {
      if (memoryRefreshToken) return memoryRefreshToken;
      throw error;
    }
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

  const arm = (delay: number) => {
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      if (closed || signedOut || !current) return;
      if (!expiring(current)) {
        schedule(current);
        return;
      }
      void ensureFresh(false)
        .catch(() => null)
        .then(() => {
          if (closed || signedOut || timer || !current || current.expiresAt === null || expired(current)) return;
          if (!expiring(current)) schedule(current);
          else arm(Math.min(current.expiresAt * 1000 - now(), CF_AUTH_RETRY_MS));
        });
    }, delay);
  };

  const schedule = (session: AuthSession) => {
    clearTimer();
    if (closed || session.expiresAt === null) return;
    arm(Math.max(0, session.expiresAt * 1000 - now() - margin));
  };

  const cancelRenewals = (keep?: AbortSignal) => {
    const cancelled = renewals.filter(renewal => renewal.abort.signal !== keep);
    renewals = renewals.filter(renewal => renewal.abort.signal === keep);
    for (const { abort } of cancelled) abort.abort();
  };

  const commit = (session: AuthSession, event: AuthChangeEvent | null) => {
    current = session;
    schedule(session);
    if (event) emit(event, session);
  };

  const drop = async () => {
    signedOut = true;
    epoch += 1;
    cancelRenewals();
    clearTimer();
    current = null;
    forget();
    void takeCode();
    if (mobile) await withStore(target => target.clear()).catch(() => null);
    if (loaded) emit('SIGNED_OUT', null);
  };

  async function runRefresh(started: number, signal: AbortSignal): Promise<AuthSession | null> {
    const stale = () => started !== epoch || closed || signal.aborted;
    const unlessStale = (error: unknown) => {
      if (stale()) return null;
      throw error;
    };
    const newer = () => {
      const newest = renewals.at(-1);
      return newest?.abort.signal === signal ? undefined : newest?.answer;
    };
    const supersedingSession = () => {
      const answer = newer();
      if (answer) return answer;
      if (!current && !closed && !signedOut) throw new CfAuthError(409, 'superseded');
      return current;
    };
    const refreshToken = mobile ? await readRefreshToken() : null;
    if (stale()) return supersedingSession();
    if (mobile && !refreshToken) {
      await drop();
      return null;
    }
    const sent = await pendingCode();
    if (stale()) return supersedingSession();
    const sentAt = now();
    const response = await request(`${baseUrl}/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...(refreshToken ? { refresh_token: refreshToken } : {}), ...codeField(sent) }),
      signal,
      ...(mobile ? {} : { credentials: 'include' as const }),
    }).catch(unlessStale);
    if (stale() || !response) return supersedingSession();
    if (response.status === 401) {
      const answer = newer();
      if (answer) return answer;
      await drop();
      return null;
    }
    if (!response.ok) throw new CfAuthError(response.status, await errorCode(response));
    const reply: unknown = await response.json().catch(unlessStale);
    if (stale()) return supersedingSession();
    const body = tokenBody(reply, now());
    cancelRenewals(signal);
    if (mobile && body.refreshToken) {
      await remember(body.refreshToken);
      if (stale()) return supersedingSession();
    }
    const answeredInTime = Math.abs(now() - sentAt) < CF_AUTH_ABANDON_MS;
    if (mobile ? body.refreshToken && !unsaved : body.rotated && answeredInTime) finishCode(sent);
    const previous = current;
    commit(body.session, loaded ? (previous?.userId === body.session.userId ? 'TOKEN_REFRESHED' : 'SIGNED_IN') : null);
    return body.session;
  }

  const age = (renewal: Renewal) => Math.abs(now() - renewal.startedAt);

  const renew = (joinWithinMs: number): Promise<AuthSession | null> => {
    const newest = renewals.at(-1);
    if (newest?.epoch === epoch && age(newest) < joinWithinMs) return withinLimit(newest.answer);
    for (const renewal of renewals) if (age(renewal) >= CF_AUTH_ABANDON_MS) renewal.abort.abort();
    const abort = new AbortController();
    const answer = runRefresh(epoch, abort.signal).finally(() => {
      renewals = renewals.filter(renewal => renewal.abort !== abort);
    });
    renewals.push({ epoch, startedAt: now(), abort, answer });
    return withinLimit(answer);
  };

  async function ensureFresh(force: boolean, rejectedToken?: string, joinWithinMs = CF_AUTH_ABANDON_MS): Promise<AuthSession | null> {
    if (closed || signedOut) return current;
    if (current && !expiring(current) && (!force || (rejectedToken !== undefined && current.accessToken !== rejectedToken))) return current;
    try {
      return await renew(joinWithinMs);
    } catch (error) {
      if (!force && current && !expired(current)) return current;
      throw error;
    } finally {
      loaded = true;
    }
  }

  const logout = (scope: 'current' | 'all' | 'others', refreshToken: string | null, renewalCode: string) =>
    request(`${baseUrl}/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scope, ...(refreshToken ? { refresh_token: refreshToken } : {}), ...codeField(renewalCode) }),
      ...(mobile ? {} : { credentials: 'include' as const }),
    });

  const post = (path: string, body: Record<string, string>, init: RequestInit = {}) =>
    request(`${baseUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...init });

  async function signInWith(reply: Promise<Response>): Promise<AuthSession> {
    const requested = resets;
    const response = await reply;
    if (!response.ok) throw await refusal(response);
    const { session, refreshToken } = tokenBody(await response.json(), now());
    if (mobile && !refreshToken) throw new CfAuthError(502, 'invalid_response');
    if (closed || requested !== resets) throw new CfAuthError(409, 'superseded');
    epoch += 1;
    const started = epoch;
    if (mobile && refreshToken) await remember(refreshToken);
    if (closed || started !== epoch) throw new CfAuthError(409, 'superseded');
    code = '';
    codeKnown = codeUnsaved = true;
    void takeCode();
    signedOut = false;
    loaded = true;
    commit(session, 'SIGNED_IN');
    cancelRenewals();
    return session;
  }

  return {
    session: () => ensureFresh(false),

    retry: () => ensureFresh(false, undefined, CF_AUTH_SAME_WAKE_MS),

    async getAccessToken(tokenOptions = {}) {
      const force = tokenOptions.forceRefresh === true;
      return (await ensureFresh(force, force ? tokenOptions.rejectedToken : undefined))?.accessToken ?? null;
    },

    async verifiedUserId() {
      const me = (token: string) => request(`${baseUrl}/v1/auth/me`, { headers: { authorization: `Bearer ${token}` } });
      const first = (await ensureFresh(false))?.accessToken;
      if (!first) return null;
      let token = first;
      let response = await me(token);
      if (response.status === 401) {
        const fresh = (await ensureFresh(true, token))?.accessToken;
        if (fresh && fresh !== token) {
          void response.body?.cancel().catch(() => undefined);
          token = fresh;
          response = await me(token);
        }
      }
      if (response.status === 401) {
        if (token === first && current?.accessToken === token) throw new CfAuthError(409, 'superseded');
        if (current?.accessToken === token) await drop();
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
        const refreshToken = mobile ? await readRefreshToken() : null;
        if (mobile && !refreshToken) return;
        const response = await logout(serverScope, refreshToken, await changeCode(known => known).catch(() => code));
        if (!response.ok) throw new CfAuthError(response.status, await errorCode(response));
        return;
      }
      signedOut = true;
      epoch += 1;
      resets += 1;
      cancelRenewals();
      clearTimer();
      current = null;
      let refreshToken = memoryRefreshToken;
      forget();
      let failure: unknown = null;
      if (mobile) {
        await withStore(async target => {
          try {
            refreshToken ??= await target.get();
          } catch (error) {
            failure = error;
          }
          await target.clear();
        }).catch((error: unknown) => {
          failure ??= error;
        });
      }
      if (!mobile || refreshToken) {
        try {
          const response = await logout(serverScope, refreshToken, await takeCode());
          if (!response.ok && response.status !== 401) failure ??= new CfAuthError(response.status, await errorCode(response));
        } catch (error) {
          failure ??= error;
        }
      }
      emit('SIGNED_OUT', null);
      if (failure) throw failure;
    },

    googleStartUrl: start => cfGoogleStartUrl({ ...start, apiUrl: baseUrl }),

    async exchangeCode(code, codeVerifier) {
      if (!mobile) throw new Error('exchangeCode is the app sign-in; the web signs in through the refresh cookie');
      return signInWith(post('/v1/auth/exchange', { code, code_verifier: codeVerifier }));
    },

    async emailCodeAvailable() {
      const response = await request(`${baseUrl}/v1/auth/methods`);
      if (response.status === 404) return false;
      if (!response.ok) throw await refusal(response);
      const { methods } = (await response.json()) as { methods?: unknown };
      return Array.isArray(methods) && methods.includes('email_code');
    },

    async startEmailCode(email) {
      const response = await post('/v1/auth/email/start', { email });
      if (!response.ok) throw await refusal(response);
    },

    verifyEmailCode: (email, code) =>
      signInWith(post('/v1/auth/email/verify', { email, code, platform: options.platform }, mobile ? {} : { credentials: 'include' })),

    close() {
      closed = true;
      epoch += 1;
      resets += 1;
      cancelRenewals();
      forget();
      clearTimer();
      subscribers.clear();
    },
  };
}

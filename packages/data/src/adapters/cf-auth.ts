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

export interface PendingSignOutStore {
  get(): string | null;
  set(renewalCode: string | null): void;
}

export type CfAuthPlatform = 'web' | 'mobile';

export interface CfAuthOptions {
  baseUrl: string;
  platform: CfAuthPlatform;
  refreshTokenStore?: RefreshTokenStore;
  renewalCodes?: RenewalCodeStore;
  pendingSignOut?: PendingSignOutStore;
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
  finishSignOut(): Promise<void>;
  onUnavailable(listener: (error: unknown) => void): () => void;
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

type Repeat = { refreshToken: string; code: string };

const refusedSession = (error: unknown) => error instanceof CfAuthError && error.status === 401;
const unconfirmedSignOut = (error: unknown) => new CfAuthError(error instanceof CfAuthError ? error.status : 0, 'sign_out_unconfirmed');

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
  const unavailableListeners = new Set<(error: unknown) => void>();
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
  let repeat: Repeat | null = null;
  let finishing: Promise<void> | null = null;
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

  const remember = async (token: string, renewed: Repeat | null = null) => {
    memoryRefreshToken = token;
    unsaved = true;
    repeat = renewed;
    await withStore(async () => null);
  };

  const forget = () => {
    memoryRefreshToken = null;
    unsaved = false;
    repeat = null;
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
          if (closed || signedOut || timer || !current || current.expiresAt === null) return;
          if (!expiring(current)) schedule(current);
          else arm(expired(current) ? CF_AUTH_ABANDON_MS : Math.min(current.expiresAt * 1000 - now(), CF_AUTH_RETRY_MS));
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

  const ask = async <T>(path: string, init: RequestInit, read: (response: Response) => Promise<T>, limitMs = CF_AUTH_TIMEOUT_MS): Promise<T> => {
    const abort = new AbortController();
    try {
      return await withinLimit(request(`${baseUrl}${path}`, { ...init, signal: abort.signal }).then(read), limitMs);
    } catch (error) {
      abort.abort();
      throw error;
    }
  };

  const posting = (body: Record<string, string | undefined>, credentials = false): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    ...(credentials && !mobile ? { credentials: 'include' as const } : {}),
  });

  const accepted = async (response: Response) => {
    if (!response.ok) throw await refusal(response);
  };

  const logout = (scope: 'current' | 'all' | 'others', refreshToken: string | null, renewalCode: string, limitMs?: number) => {
    const init = posting({ scope, ...(refreshToken ? { refresh_token: refreshToken } : {}), ...codeField(renewalCode) }, true);
    return mobile ? withinLimit(request(`${baseUrl}/v1/auth/logout`, init).then(accepted), limitMs) : ask('/v1/auth/logout', init, accepted, limitMs);
  };

  const endSession = (scope: 'current' | 'all', refreshToken: string | null, renewalCode: string) =>
    logout(scope, refreshToken, renewalCode, CF_AUTH_SIGN_OUT_MS).catch((error: unknown) => {
      if (!refusedSession(error)) throw unconfirmedSignOut(error);
    });

  const leaveBrowser = (scope: 'current' | 'all', renewalCode: string | Promise<string>): Promise<void> => {
    const leave = async () => {
      const last = await renewalCode;
      options.pendingSignOut?.set(last);
      await endSession(scope, null, last);
      options.pendingSignOut?.set(null);
    };
    finishing ??= leave().finally(() => (finishing = null));
    return finishing;
  };

  const signOutLeft = () => options.pendingSignOut?.get() ?? null;

  const finishSignOut = (): Promise<void> => {
    if (finishing) return finishing;
    const left = signOutLeft();
    return left === null ? Promise.resolve() : leaveBrowser('current', left);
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
    const newest = await (mobile ? readRefreshToken() : null);
    if (stale()) return supersedingSession();
    const leaving = signOutLeft() !== null;
    if (leaving) void finishSignOut().catch(() => undefined);
    if (leaving || (mobile && !newest)) {
      await drop();
      return null;
    }
    const sent = await pendingCode();
    if (stale()) return supersedingSession();
    const refreshToken = unsaved && repeat?.code === sent ? repeat.refreshToken : newest;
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
      await remember(body.refreshToken, refreshToken && sent ? { refreshToken, code: sent } : null);
      if (stale()) return supersedingSession();
    }
    const answeredInTime = Math.abs(now() - sentAt) < CF_AUTH_ABANDON_MS;
    if (mobile ? body.refreshToken && !unsaved : body.rotated && answeredInTime) finishCode(sent);
    commit(body.session, loaded ? 'TOKEN_REFRESHED' : null);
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
      const usable = current && !expired(current);
      if (!force && usable) return current;
      if (current && !usable) for (const listener of [...unavailableListeners]) listener(error);
      throw error;
    } finally {
      loaded = true;
    }
  }

  async function signInWith(path: string, body: Record<string, string>): Promise<AuthSession> {
    const requested = resets;
    await finishSignOut().catch(() => undefined);
    const { session, refreshToken } = await ask(
      path,
      posting(body, true),
      async response => {
        await accepted(response);
        return tokenBody(await response.json(), now());
      },
      CF_AUTH_SIGN_IN_MS,
    );
    if (mobile && !refreshToken) throw new CfAuthError(502, 'invalid_response');
    if (closed || requested !== resets) throw new CfAuthError(409, 'superseded');
    epoch += 1;
    const started = epoch;
    if (mobile && refreshToken) await remember(refreshToken);
    if (closed || started !== epoch) throw new CfAuthError(409, 'superseded');
    code = '';
    codeKnown = codeUnsaved = true;
    void takeCode();
    options.pendingSignOut?.set(null);
    signedOut = false;
    loaded = true;
    commit(session, 'SIGNED_IN');
    cancelRenewals();
    return session;
  }

  const identityOf = (token: string): Promise<string | null> =>
    ask('/v1/auth/me', { headers: { authorization: `Bearer ${token}` } }, async response => {
      if (response.status === 401) {
        void response.body?.cancel().catch(() => undefined);
        return null;
      }
      await accepted(response);
      const body = (await response.json()) as { user_id?: unknown };
      if (typeof body.user_id !== 'string') throw new CfAuthError(502, 'invalid_response');
      return body.user_id;
    });

  return {
    session: () => ensureFresh(false),

    retry: () => ensureFresh(false, undefined, CF_AUTH_SAME_WAKE_MS),

    finishSignOut: () => finishSignOut(),

    onUnavailable(listener) {
      unavailableListeners.add(listener);
      return () => void unavailableListeners.delete(listener);
    },

    async getAccessToken(tokenOptions = {}) {
      const force = tokenOptions.forceRefresh === true;
      return (await ensureFresh(force, force ? tokenOptions.rejectedToken : undefined))?.accessToken ?? null;
    },

    async verifiedUserId() {
      const first = (await ensureFresh(false))?.accessToken;
      if (!first) return null;
      let token = first;
      let userId = await identityOf(token);
      if (userId === null) {
        const fresh = (await ensureFresh(true, token))?.accessToken;
        if (fresh && fresh !== token) {
          token = fresh;
          userId = await identityOf(token);
        }
      }
      if (userId !== null) return userId;
      if (token === first && current?.accessToken === token) throw new CfAuthError(409, 'superseded');
      if (current?.accessToken === token) await drop();
      return null;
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
        await logout(serverScope, refreshToken, await changeCode(known => known).catch(() => code));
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
      } else options.pendingSignOut?.set('');
      const renewalCode = takeCode();
      const leaving = mobile ? null : leaveBrowser(serverScope, renewalCode);
      emit('SIGNED_OUT', null);
      try {
        if (refreshToken) await endSession(serverScope, refreshToken, await renewalCode);
        await leaving;
      } catch (error) {
        failure ??= error;
      }
      if (failure) throw failure;
    },

    googleStartUrl: start => cfGoogleStartUrl({ ...start, apiUrl: baseUrl }),

    async exchangeCode(code, codeVerifier) {
      if (!mobile) throw new Error('exchangeCode is the app sign-in; the web signs in through the refresh cookie');
      return signInWith('/v1/auth/exchange', { code, code_verifier: codeVerifier });
    },

    emailCodeAvailable: () =>
      ask('/v1/auth/methods', {}, async response => {
        if (response.status === 404) return false;
        await accepted(response);
        const { methods } = (await response.json()) as { methods?: unknown };
        return Array.isArray(methods) && methods.includes('email_code');
      }),

    startEmailCode: email => ask('/v1/auth/email/start', posting({ email }), accepted, CF_AUTH_SIGN_IN_MS),

    verifyEmailCode: (email, code) => signInWith('/v1/auth/email/verify', { email, code, platform: options.platform }),

    close() {
      closed = true;
      epoch += 1;
      resets += 1;
      cancelRenewals();
      forget();
      clearTimer();
      subscribers.clear();
      unavailableListeners.clear();
    },
  };
}

import {
  canonicalTarget,
  isRealtimeTarget,
  matchesChangeBinding,
  parseEqFilter,
  parseRealtimeFrame,
  realtimeTableScope,
  REALTIME_SCOPE_COLUMN,
  type RealtimeChangeEvent,
  type RealtimeScope,
} from '@clube-do-jogo/domain/realtime';
import type { RealtimePort } from '../port';
import { CHANNEL_RELEASE_MS, CHANNEL_REOPEN_MS, type ChangeBinding, type ChangeListener, type TableChange } from '../realtime';
import type { CfAuthPort } from './cf-auth';

export const CF_REALTIME_PING_MS = 25_000;
export const CF_REALTIME_PONG_TIMEOUT_MS = 10_000;
export const CF_REALTIME_RENEW_BEFORE_MS = 30_000;
export const CF_REALTIME_MIN_RENEW_MS = 1_000;
const MAX_SEEN_FRAME_IDS = 256;
export const CF_REALTIME_REFUSED_CODES: ReadonlySet<number> = new Set([4001, 4003]);
export const CF_REALTIME_SESSION_EXPIRED = 'session_expired';

export interface RealtimeSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason?: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type RealtimeSocketFactory = new (url: string) => RealtimeSocket;

export interface CfRealtimeOptions {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  userId?: string | null;
  clubId?: string | null;
  fetch?: typeof fetch;
  WebSocket?: RealtimeSocketFactory;
  pingIntervalMs?: number;
  pongTimeoutMs?: number;
  releaseMs?: number;
  reopenMs?: readonly number[];
  renewBeforeMs?: number;
  onOnline?: (wake: () => void) => () => void;
}

export interface CfRealtimePort extends RealtimePort {
  close(): void;
}

export interface CfRealtimeHubOptions extends Omit<CfRealtimeOptions, 'getAccessToken' | 'userId' | 'clubId'> {
  auth: CfAuthPort;
}

export interface CfRealtimeHub {
  readonly auth: CfAuthPort;
  scope(clubId: string | null): CfRealtimePort;
  close(): void;
}

type Release = (now?: boolean) => void;

interface Connections {
  watch(route: Route, bindings: readonly ChangeBinding[], listener: ChangeListener): Release;
  close(): void;
}

type Route = { scope: RealtimeScope; target: string; key: string };
type Entry = { bindings: readonly ChangeBinding[]; listener: ChangeListener };
type Timer = ReturnType<typeof setTimeout>;
type Ticket = { url: string; authExpiresAt: number | null };
type TicketOutcome = Ticket | 'refused' | 'failed' | 'stale';

type Connection = {
  route: Route;
  entries: Set<Entry>;
  seenIds: Set<string>;
  status?: string;
  socket?: RealtimeSocket;
  pending?: RealtimeSocket;
  authExpiresAt?: number;
  generation: number;
  dialing?: number;
  renewing?: number;
  attempts: number;
  halted: boolean;
  release?: Timer;
  reopen?: Timer;
  renew?: Timer;
  expire?: Timer;
  ping?: ReturnType<typeof setInterval>;
  pong?: Timer;
};

function silence(socket: RealtimeSocket, code: number, reason: string): void {
  socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
  try {
    socket.close(code, reason);
  } catch {
    return;
  }
}

export function realtimeRoute(bindings: readonly ChangeBinding[], context: { userId?: string | null; clubId?: string | null }): Route | null {
  if (!bindings.length) return null;
  const scopes = new Set(bindings.map(binding => realtimeTableScope(binding.table)));
  const [scope] = scopes;
  if (scopes.size !== 1 || !scope) return null;
  const column = REALTIME_SCOPE_COLUMN[scope];
  const named = new Set<string>();
  for (const binding of bindings) {
    if (!binding.filter) continue;
    const filter = parseEqFilter(binding.filter);
    if (!filter) return null;
    if (filter.column === column) named.add(canonicalTarget(scope, filter.value));
  }
  if (named.size > 1) return null;
  const fallback = scope === 'user' ? context.userId : scope === 'club' ? context.clubId : null;
  const target = [...named][0] ?? (fallback ? canonicalTarget(scope, fallback) : undefined);
  if (!target || !isRealtimeTarget(scope, target)) return null;
  if (scope === 'user' && context.userId && canonicalTarget('user', context.userId) !== target) return null;
  return { scope, target, key: `${scope}:${target}` };
}

function ticketBody(route: Route): Record<string, unknown> {
  if (route.scope === 'club') return { scope: 'club', clubId: route.target };
  if (route.scope === 'goty') return { scope: 'goty', editionYear: Number(route.target) };
  return { scope: 'user' };
}

function tableChange(event: RealtimeChangeEvent): TableChange {
  return {
    schema: 'public',
    table: event.table,
    commit_timestamp: event.commit_timestamp,
    eventType: event.eventType,
    new: event.new,
    old: event.old,
    errors: [],
  } as unknown as TableChange;
}

export function createCfRealtimePort(options: CfRealtimeOptions): CfRealtimePort {
  const connections = createConnections(options);
  return {
    watch(bindings, listener) {
      const route = realtimeRoute(bindings, options);
      if (!route) {
        listener.onStatus?.('CHANNEL_ERROR');
        return () => undefined;
      }
      return connections.watch(route, bindings, listener);
    },
    close: connections.close,
  };
}

type HubScope = { clubId: string | null; closed: boolean };
type HubWatch = { scope: HubScope; bindings: readonly ChangeBinding[]; listener: ChangeListener; stop: Release | null };

export function createCfRealtimeHub(options: CfRealtimeHubOptions): CfRealtimeHub {
  const { auth, ...connectionOptions } = options;
  const watches = new Set<HubWatch>();
  let connections: Connections | null = null;
  let userId: string | null = null;
  let known = false;
  let closed = false;

  const attach = (watch: HubWatch) => {
    if (!connections) return;
    const route = realtimeRoute(watch.bindings, { userId, clubId: watch.scope.clubId });
    if (!route) {
      watch.listener.onStatus?.('CHANNEL_ERROR');
      return;
    }
    const current = connections;
    const stop = current.watch(route, watch.bindings, watch.listener);
    if (connections === current && watches.has(watch)) watch.stop = stop;
    else stop(true);
  };

  const release = (watch: HubWatch, now: boolean) => {
    if (!watches.delete(watch)) return;
    watch.stop?.(now);
    watch.stop = null;
  };

  const dropConnections = () => {
    for (const watch of watches) watch.stop = null;
    connections?.close();
    connections = null;
  };

  const rescope = (next: string | null) => {
    if (closed || (known && next === userId)) return;
    known = true;
    dropConnections();
    userId = next;
    if (next) connections = createConnections({ ...connectionOptions, getAccessToken: () => auth.getAccessToken() });
    for (const watch of [...watches]) {
      if (!watches.has(watch)) continue;
      if (next) attach(watch);
      else watch.listener.onStatus?.('CLOSED');
    }
  };

  let unsubscribe: (() => void) | null = null;

  return {
    auth,
    scope(clubId) {
      if (!closed) unsubscribe ??= auth.onChange((_event, session) => rescope(session?.userId ?? null));
      const scope: HubScope = { clubId, closed: false };
      return {
        watch(bindings, listener) {
          if (closed || scope.closed) {
            listener.onStatus?.('CHANNEL_ERROR');
            return () => undefined;
          }
          const watch: HubWatch = { scope, bindings, listener, stop: null };
          watches.add(watch);
          attach(watch);
          return () => release(watch, false);
        },
        close() {
          scope.closed = true;
          for (const watch of [...watches]) if (watch.scope === scope) release(watch, true);
        },
      };
    },
    close() {
      if (closed) return;
      closed = true;
      unsubscribe?.();
      dropConnections();
      watches.clear();
    },
  };
}

function createConnections(options: Omit<CfRealtimeOptions, 'userId' | 'clubId'>): Connections {
  const request = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const Socket = options.WebSocket ?? (globalThis as { WebSocket?: RealtimeSocketFactory }).WebSocket;
  const pingMs = options.pingIntervalMs ?? CF_REALTIME_PING_MS;
  const pongMs = options.pongTimeoutMs ?? CF_REALTIME_PONG_TIMEOUT_MS;
  const releaseMs = options.releaseMs ?? CHANNEL_RELEASE_MS;
  const reopenMs = options.reopenMs?.length ? options.reopenMs : CHANNEL_REOPEN_MS;
  const renewBeforeMs = options.renewBeforeMs ?? CF_REALTIME_RENEW_BEFORE_MS;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const connections = new Map<string, Connection>();
  let disposed = false;

  const live = (connection: Connection) => !disposed && connections.get(connection.route.key) === connection;

  const notify = (connection: Connection, send: (entry: Entry) => void) => {
    for (const entry of [...connection.entries]) {
      if (!live(connection)) return;
      if (connection.entries.has(entry)) send(entry);
    }
  };

  const report = (connection: Connection, status: string) => {
    connection.status = status;
    notify(connection, ({ listener }) => listener.onStatus?.(status));
  };

  const stopLive = (connection: Connection) => {
    clearInterval(connection.ping);
    clearTimeout(connection.pong);
    clearTimeout(connection.renew);
    clearTimeout(connection.expire);
    connection.ping = connection.pong = connection.renew = connection.expire = undefined;
    connection.authExpiresAt = undefined;
  };

  const stopTimers = (connection: Connection) => {
    stopLive(connection);
    clearTimeout(connection.reopen);
    connection.reopen = undefined;
  };

  const detach = (connection: Connection) => {
    const { socket, pending } = connection;
    connection.socket = connection.pending = undefined;
    connection.generation += 1;
    stopTimers(connection);
    if (pending) silence(pending, 1000, 'released');
    if (socket) silence(socket, 1000, 'released');
  };

  const teardown = (connection: Connection) => {
    clearTimeout(connection.release);
    connection.release = undefined;
    detach(connection);
    if (connections.get(connection.route.key) === connection) connections.delete(connection.route.key);
  };

  const halt = (connection: Connection) => {
    detach(connection);
    connection.halted = true;
    report(connection, 'CLOSED');
  };

  const retry = (connection: Connection, status: string) => {
    if (live(connection) && connection.entries.size === 0) {
      teardown(connection);
      return;
    }
    detach(connection);
    if (!live(connection)) return;
    report(connection, status);
    if (!live(connection) || connection.entries.size === 0) return;
    const delay = reopenMs[Math.min(connection.attempts, reopenMs.length - 1)];
    connection.attempts += 1;
    connection.reopen = setTimeout(() => {
      connection.reopen = undefined;
      void connect(connection);
    }, delay);
  };

  const deliver = (connection: Connection, raw: unknown) => {
    if (raw === 'pong') {
      clearTimeout(connection.pong);
      connection.pong = undefined;
      return;
    }
    if (typeof raw !== 'string') return;
    const frame = parseRealtimeFrame(raw);
    if (frame?.type !== 'change') return;
    if (frame.id) {
      if (connection.seenIds.has(frame.id)) return;
      connection.seenIds.add(frame.id);
      if (connection.seenIds.size > MAX_SEEN_FRAME_IDS) {
        const oldest = connection.seenIds.values().next().value;
        if (oldest !== undefined) connection.seenIds.delete(oldest);
      }
    }
    const change = tableChange(frame.event);
    notify(connection, ({ bindings, listener }) => {
      if (bindings.some(binding => matchesChangeBinding(binding, frame.event))) listener.onChange(change, frame.message);
    });
  };

  const ping = (connection: Connection, socket: RealtimeSocket) => {
    if (connection.socket !== socket) return;
    try {
      socket.send('ping');
    } catch {
      retry(connection, 'CHANNEL_ERROR');
      return;
    }
    if (connection.pong) return;
    connection.pong = setTimeout(() => {
      connection.pong = undefined;
      if (connection.socket === socket) retry(connection, 'TIMED_OUT');
    }, pongMs);
  };

  const requestTicket = async (route: Route, current: () => boolean): Promise<TicketOutcome> => {
    const token = await options.getAccessToken();
    if (!current()) return 'stale';
    if (!token || !Socket) return 'refused';
    const response = await request(`${baseUrl}/v1/realtime/ticket`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(ticketBody(route)),
    });
    if (response.status === 401 || response.status === 403) return 'refused';
    if (!response.ok) return 'failed';
    const body = (await response.json()) as { url?: unknown; authExpiresAt?: unknown };
    const url = String(body.url ?? '');
    if (!/^wss?:\/\//.test(url)) return 'failed';
    const authExpiresAt = typeof body.authExpiresAt === 'string' ? Date.parse(body.authExpiresAt) : Number.NaN;
    return { url, authExpiresAt: Number.isFinite(authExpiresAt) ? authExpiresAt : null };
  };

  const fetchTicket = (route: Route, current: () => boolean): Promise<TicketOutcome> =>
    requestTicket(route, current).catch(() => 'failed' as const);

  const scheduleRenew = (
    connection: Connection,
    previous: RealtimeSocket,
    previousExpiry: number,
    generation: number,
    delay: number,
    attempt: number,
  ) => {
    clearTimeout(connection.renew);
    connection.renew = setTimeout(() => {
      connection.renew = undefined;
      if (!live(connection) || connection.generation !== generation || connection.socket !== previous) return;
      if (Date.now() >= previousExpiry) retry(connection, 'CLOSED');
      else void renew(connection, previous, previousExpiry, attempt);
    }, delay);
  };

  const retryRenew = (connection: Connection, previous: RealtimeSocket, previousExpiry: number, generation: number, attempt: number) => {
    if (!live(connection) || connection.generation !== generation || connection.socket !== previous) return;
    const remaining = previousExpiry - Date.now();
    if (remaining <= 0) {
      retry(connection, 'CLOSED');
      return;
    }
    const backoff = reopenMs[Math.min(attempt, reopenMs.length - 1)];
    scheduleRenew(connection, previous, previousExpiry, generation, Math.min(backoff, remaining), attempt + 1);
  };

  const goLive = (connection: Connection, socket: RealtimeSocket, authExpiresAt: number | null) => {
    ping(connection, socket);
    if (connection.socket !== socket) return;
    connection.ping = setInterval(() => ping(connection, socket), pingMs);
    if (authExpiresAt === null) return;
    connection.authExpiresAt = authExpiresAt;
    const generation = connection.generation;
    connection.expire = setTimeout(() => {
      connection.expire = undefined;
      if (live(connection) && connection.generation === generation && connection.socket === socket) retry(connection, 'CLOSED');
    }, Math.max(0, authExpiresAt - Date.now()));
    const delay = Math.max(CF_REALTIME_MIN_RENEW_MS, authExpiresAt - Date.now() - renewBeforeMs);
    scheduleRenew(connection, socket, authExpiresAt, generation, delay, 0);
  };

  const wire = (connection: Connection, socket: RealtimeSocket) => {
    let failed = false;
    socket.onmessage = event => {
      if (connection.socket === socket) deliver(connection, event.data);
    };
    socket.onerror = () => {
      failed = true;
    };
    socket.onclose = event => {
      if (connection.socket !== socket) return;
      if (connection.entries.size === 0) teardown(connection);
      else if (event.code === 4001 && event.reason === CF_REALTIME_SESSION_EXPIRED) retry(connection, 'CLOSED');
      else if (CF_REALTIME_REFUSED_CODES.has(event.code)) halt(connection);
      else retry(connection, failed ? 'CHANNEL_ERROR' : 'CLOSED');
    };
  };

  async function connect(connection: Connection): Promise<void> {
    detach(connection);
    connection.halted = false;
    const generation = connection.generation;
    connection.dialing = generation;
    const current = () => live(connection) && connection.generation === generation;
    const ticket = await fetchTicket(connection.route, current);
    if (ticket === 'stale' || !current()) return;
    connection.dialing = undefined;
    if (ticket === 'refused') {
      halt(connection);
      return;
    }
    if (ticket === 'failed') {
      retry(connection, 'CHANNEL_ERROR');
      return;
    }
    const socket = new Socket!(ticket.url);
    connection.socket = socket;
    wire(connection, socket);
    socket.onopen = () => {
      if (connection.socket !== socket) return;
      connection.attempts = 0;
      report(connection, 'SUBSCRIBED');
      if (connection.socket === socket) goLive(connection, socket, ticket.authExpiresAt);
    };
  }

  async function renew(connection: Connection, previous: RealtimeSocket, previousExpiry: number, attempt = 0): Promise<void> {
    const generation = connection.generation;
    const current = () => live(connection) && connection.generation === generation && connection.socket === previous;
    if (!current() || connection.entries.size === 0) return;
    connection.renewing = generation;
    let ticket: TicketOutcome;
    try {
      ticket = await fetchTicket(connection.route, current);
    } finally {
      if (connection.renewing === generation) connection.renewing = undefined;
    }
    if (ticket === 'stale' || !current() || connection.entries.size === 0) return;
    if (ticket === 'refused') {
      halt(connection);
      return;
    }
    if (ticket === 'failed') {
      retryRenew(connection, previous, previousExpiry, generation, attempt);
      return;
    }
    const next = new Socket!(ticket.url);
    connection.pending = next;
    const failPending = (refused: boolean) => {
      if (connection.pending !== next) return;
      connection.pending = undefined;
      silence(next, 1000, 'released');
      if (refused) halt(connection);
      else retryRenew(connection, previous, previousExpiry, generation, attempt);
    };
    const remaining = previousExpiry - Date.now();
    if (remaining <= 0) {
      failPending(false);
      return;
    }
    next.onopen = () => {
      if (connection.pending !== next) return;
      connection.pending = undefined;
      if (!current()) {
        silence(next, 1000, 'released');
        return;
      }
      stopLive(connection);
      silence(previous, 1000, 'renewed');
      connection.socket = next;
      wire(connection, next);
      goLive(connection, next, ticket.authExpiresAt);
    };
    next.onclose = event => {
      const refused = CF_REALTIME_REFUSED_CODES.has(event.code) && !(event.code === 4001 && event.reason === CF_REALTIME_SESSION_EXPIRED);
      failPending(refused);
    };
    next.onerror = () => failPending(false);
  }

  const open = (route: Route): Connection => {
    const connection: Connection = { route, entries: new Set(), seenIds: new Set(), generation: 0, attempts: 0, halted: false };
    connections.set(route.key, connection);
    void connect(connection);
    return connection;
  };

  const idle = (connection: Connection) =>
    !connection.halted && !connection.socket && !connection.reopen && connection.dialing !== connection.generation;

  const stopOnline = options.onOnline?.(() => {
    for (const connection of [...connections.values()]) {
      if (connection.reopen) {
        connection.attempts = 0;
        void connect(connection);
      } else if (connection.socket && connection.status === 'SUBSCRIBED') ping(connection, connection.socket);
    }
  });

  return {
    watch(route, bindings, listener) {
      if (disposed) {
        listener.onStatus?.('CHANNEL_ERROR');
        return () => undefined;
      }
      const known = connections.get(route.key);
      const connection = known ?? open(route);
      clearTimeout(connection.release);
      connection.release = undefined;
      const entry: Entry = { bindings, listener };
      connection.entries.add(entry);
      if (known && (known.halted || idle(known))) void connect(connection);
      else {
        if (connection.status) listener.onStatus?.(connection.status);
        if (
          known &&
          connection.socket &&
          connection.authExpiresAt !== undefined &&
          !connection.renew &&
          !connection.pending &&
          connection.renewing !== connection.generation
        ) {
          if (Date.now() >= connection.authExpiresAt) retry(connection, 'CLOSED');
          else {
            const delay = Math.max(0, connection.authExpiresAt - Date.now() - renewBeforeMs);
            scheduleRenew(connection, connection.socket, connection.authExpiresAt, connection.generation, delay, 0);
          }
        }
      }
      return (now = false) => {
        if (!connection.entries.delete(entry) || connection.entries.size > 0) return;
        if (now || !connection.socket || connection.status !== 'SUBSCRIBED') {
          teardown(connection);
          return;
        }
        connection.release = setTimeout(() => teardown(connection), releaseMs);
      };
    },
    close() {
      disposed = true;
      stopOnline?.();
      for (const connection of [...connections.values()]) teardown(connection);
    },
  };
}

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

export const CF_REALTIME_PING_MS = 25_000;
export const CF_REALTIME_PONG_TIMEOUT_MS = 10_000;
export const CF_REALTIME_REFUSED_CODES: ReadonlySet<number> = new Set([4001, 4003]);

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
}

export interface CfRealtimePort extends RealtimePort {
  close(): void;
}

type Route = { scope: RealtimeScope; target: string; key: string };
type Entry = { bindings: readonly ChangeBinding[]; listener: ChangeListener };
type Timer = ReturnType<typeof setTimeout>;

type Connection = {
  route: Route;
  entries: Set<Entry>;
  status?: string;
  socket?: RealtimeSocket;
  generation: number;
  attempts: number;
  halted: boolean;
  release?: Timer;
  reopen?: Timer;
  ping?: ReturnType<typeof setInterval>;
  pong?: Timer;
};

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
  const request = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const Socket = options.WebSocket ?? (globalThis as { WebSocket?: RealtimeSocketFactory }).WebSocket;
  const pingMs = options.pingIntervalMs ?? CF_REALTIME_PING_MS;
  const pongMs = options.pongTimeoutMs ?? CF_REALTIME_PONG_TIMEOUT_MS;
  const releaseMs = options.releaseMs ?? CHANNEL_RELEASE_MS;
  const reopenMs = options.reopenMs?.length ? options.reopenMs : CHANNEL_REOPEN_MS;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const connections = new Map<string, Connection>();
  let disposed = false;

  const live = (connection: Connection) => !disposed && connections.get(connection.route.key) === connection;

  const report = (connection: Connection, status: string) => {
    connection.status = status;
    for (const { listener } of [...connection.entries]) listener.onStatus?.(status);
  };

  const stopTimers = (connection: Connection) => {
    clearInterval(connection.ping);
    clearTimeout(connection.pong);
    clearTimeout(connection.reopen);
    connection.ping = connection.pong = connection.reopen = undefined;
  };

  const detach = (connection: Connection) => {
    const socket = connection.socket;
    connection.socket = undefined;
    connection.generation += 1;
    stopTimers(connection);
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    try {
      socket.close(1000, 'released');
    } catch {
      return;
    }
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
    const change = tableChange(frame.event);
    for (const { bindings, listener } of [...connection.entries]) {
      if (bindings.some(binding => matchesChangeBinding(binding, frame.event))) listener.onChange(change);
    }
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

  async function connect(connection: Connection): Promise<void> {
    detach(connection);
    connection.halted = false;
    const generation = connection.generation;
    const current = () => live(connection) && connection.generation === generation;
    let url: string;
    try {
      const token = await options.getAccessToken();
      if (!current()) return;
      if (!token || !Socket) {
        halt(connection);
        return;
      }
      const response = await request(`${baseUrl}/v1/realtime/ticket`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(ticketBody(connection.route)),
      });
      if (!current()) return;
      if (response.status === 401 || response.status === 403) {
        halt(connection);
        return;
      }
      if (!response.ok) {
        retry(connection, 'CHANNEL_ERROR');
        return;
      }
      url = String(((await response.json()) as { url?: unknown }).url ?? '');
      if (!current()) return;
      if (!/^wss?:\/\//.test(url)) {
        retry(connection, 'CHANNEL_ERROR');
        return;
      }
    } catch {
      if (current()) retry(connection, 'CHANNEL_ERROR');
      return;
    }
    const socket = new Socket!(url);
    connection.socket = socket;
    let failed = false;
    socket.onopen = () => {
      if (connection.socket !== socket) return;
      connection.attempts = 0;
      report(connection, 'SUBSCRIBED');
      if (connection.socket !== socket) return;
      ping(connection, socket);
      connection.ping = setInterval(() => ping(connection, socket), pingMs);
    };
    socket.onmessage = event => {
      if (connection.socket === socket) deliver(connection, event.data);
    };
    socket.onerror = () => {
      failed = true;
    };
    socket.onclose = event => {
      if (connection.socket !== socket) return;
      if (CF_REALTIME_REFUSED_CODES.has(event.code)) halt(connection);
      else retry(connection, failed ? 'CHANNEL_ERROR' : 'CLOSED');
    };
  }

  const open = (route: Route): Connection => {
    const connection: Connection = { route, entries: new Set(), generation: 0, attempts: 0, halted: false };
    connections.set(route.key, connection);
    void connect(connection);
    return connection;
  };

  return {
    watch(bindings, listener) {
      const route = disposed ? null : realtimeRoute(bindings, options);
      if (!route) {
        listener.onStatus?.('CHANNEL_ERROR');
        return () => undefined;
      }
      const known = connections.get(route.key);
      const connection = known ?? open(route);
      clearTimeout(connection.release);
      connection.release = undefined;
      const entry: Entry = { bindings, listener };
      connection.entries.add(entry);
      if (known?.halted) void connect(connection);
      else if (connection.status) listener.onStatus?.(connection.status);
      return () => {
        if (!connection.entries.delete(entry) || connection.entries.size > 0) return;
        if (!connection.socket || connection.status !== 'SUBSCRIBED') {
          teardown(connection);
          return;
        }
        connection.release = setTimeout(() => teardown(connection), releaseMs);
      };
    },
    close() {
      disposed = true;
      for (const connection of [...connections.values()]) teardown(connection);
    },
  };
}

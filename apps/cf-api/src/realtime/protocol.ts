import {
  canonicalTarget,
  isRealtimeScope,
  isRealtimeTarget,
  matchesChangeBinding,
  parseRealtimeEvent,
  realtimeEventTarget,
  realtimeTableScope,
  REALTIME_TABLE_SCOPES,
  REALTIME_UUID,
  sanitizeRealtimeEvent,
  type RealtimeBinding,
  type RealtimeChangeEvent,
  type RealtimeEventType,
  type RealtimeRow,
  type RealtimeScope,
  type RealtimeServerFrame,
  type RealtimeTable,
} from "@clube-do-jogo/domain/realtime";

export {
  canonicalTarget,
  isRealtimeScope,
  isRealtimeTarget,
  matchesChangeBinding,
  realtimeEventTarget,
  realtimeTableScope,
  REALTIME_TABLE_SCOPES,
  REALTIME_UUID,
  sanitizeRealtimeEvent,
  type RealtimeBinding,
  type RealtimeChangeEvent,
  type RealtimeEventType,
  type RealtimeRow,
  type RealtimeScope,
  type RealtimeServerFrame,
  type RealtimeTable,
};

export const SCOPE_HEADER = "x-rt-scope";
export const TARGET_HEADER = "x-rt-target";

export const CLOSE_SIGNED_OUT = 4001;
export const CLOSE_FORBIDDEN = 4003;

export const CLOSE_SESSION_EXPIRED_REASON = "session_expired";
export const CLOSE_LOGGED_OUT_REASON = "logged_out";

export type SocketAttachment = { userId: string; sid: string; scope: RealtimeScope; target: string; connectedAt: number; authExp: number };

export function changeEvent(table: RealtimeTable, eventType: RealtimeEventType, row: RealtimeRow, at = Date.now()): RealtimeChangeEvent {
  const deleted = eventType === "DELETE";
  const event = { table, eventType, new: deleted ? {} : row, old: deleted ? row : {}, commit_timestamp: new Date(at).toISOString() };
  return sanitizeRealtimeEvent(event) ?? { ...event, new: {}, old: {} };
}

export function routedEvent(scope: RealtimeScope, target: string, value: unknown): RealtimeChangeEvent | null {
  const parsed = parseRealtimeEvent(value);
  const event = parsed && sanitizeRealtimeEvent(parsed);
  if (!event || realtimeTableScope(event.table) !== scope) return null;
  return realtimeEventTarget(scope, event) === canonicalTarget(scope, target) ? event : null;
}

export function isAllowedSocketOrigin(origin: string | null | undefined, webOrigin: string, requestUrl: string): boolean {
  return origin == null || origin === webOrigin || origin === new URL(requestUrl).origin;
}

export function websocketUrl(requestUrl: string, scope: RealtimeScope, target: string, ticket: string): string {
  const url = new URL(`/v1/realtime/ws/${scope}/${encodeURIComponent(target)}`, requestUrl);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  url.searchParams.set("ticket", ticket);
  return url.toString();
}

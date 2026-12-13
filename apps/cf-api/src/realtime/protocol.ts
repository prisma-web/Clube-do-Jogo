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

export type SocketAttachment = { userId: string; scope: RealtimeScope; target: string; connectedAt: number };

export function changeEvent(table: RealtimeTable, eventType: RealtimeEventType, row: RealtimeRow, at = Date.now()): RealtimeChangeEvent {
  const deleted = eventType === "DELETE";
  return { table, eventType, new: deleted ? {} : row, old: deleted ? row : {}, commit_timestamp: new Date(at).toISOString() };
}

export function routedEvent(scope: RealtimeScope, target: string, value: unknown): RealtimeChangeEvent | null {
  const event = parseRealtimeEvent(value);
  if (!event || realtimeTableScope(event.table) !== scope) return null;
  return realtimeEventTarget(scope, event) === canonicalTarget(scope, target) ? event : null;
}

export function websocketUrl(requestUrl: string, scope: RealtimeScope, target: string, ticket: string): string {
  const url = new URL(`/v1/realtime/ws/${scope}/${encodeURIComponent(target)}`, requestUrl);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  url.searchParams.set("ticket", ticket);
  return url.toString();
}

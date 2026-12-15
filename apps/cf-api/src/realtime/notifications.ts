import type { Delivery } from "./deliver";
import type { Postgrest, PostgrestRow } from "./postgrest";
import {
  changeEvent,
  isRealtimeTarget,
  realtimeEventTarget,
  realtimeTableScope,
  REALTIME_UUID,
  type RealtimeEventType,
  type RealtimeTable,
} from "./protocol";

export const MAX_NOTIFICATIONS = 100;
const NOTIFICATION_LOOKBACK_MS = 5_000;

export function lowerUuid(value: unknown): string | null {
  return typeof value === "string" && REALTIME_UUID.test(value) ? value.toLowerCase() : null;
}

export function since(startedAt: number): string {
  return `gte.${new Date(startedAt - NOTIFICATION_LOOKBACK_MS).toISOString()}`;
}

export function routed(table: RealtimeTable, eventType: RealtimeEventType, row: PostgrestRow | undefined): Delivery[] {
  if (!row) return [];
  const scope = realtimeTableScope(table);
  if (!scope) return [];
  const event = changeEvent(table, eventType, row);
  const target = realtimeEventTarget(scope, event);
  return target && isRealtimeTarget(scope, target) ? [{ scope, target, event }] : [];
}

export async function createdNotifications(service: Postgrest, filters: Record<string, string>, exclude?: ReadonlySet<string>): Promise<Delivery[]> {
  const rows = await service
    .rows("user_notifications", filters, { select: "id,user_id", order: "created_at.desc,id.desc", limit: String(MAX_NOTIFICATIONS) })
    .catch(() => []);
  return rows.flatMap((row) => {
    const id = lowerUuid(row.id);
    const userId = lowerUuid(row.user_id);
    if (!id || !userId || exclude?.has(id)) return [];
    return routed("user_notifications", "INSERT", { id, user_id: userId });
  });
}

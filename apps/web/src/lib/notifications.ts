import { type DataSupabaseClient, type NotificationEntry, withNotificationImages } from "@clube-do-jogo/data";
import {
  type NotificationKind,
  type UserNotification,
} from "@clube-do-jogo/domain/notifications";
import { callRpc } from "./club-rpc";
import { dayKey, formatDayHeading } from "./when";

export type { NotificationEntry, NotificationKind, UserNotification };

export const NOTIFICATIONS_KEY = "notifications";
export const NOTIFICATIONS_PAGE = 60;

export interface UnreadSummary {
  total: number;
  clubs: Record<string, number>;
}

export async function fetchNotifications(supabase: DataSupabaseClient, limit = NOTIFICATIONS_PAGE) {
  const { data, error } = await supabase
    .from("user_notifications")
    .select("id,user_id,club_id,kind,actor_id,payload,href,read_at,created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return withNotificationImages(supabase, (data || []) as UserNotification[]);
}

export function fetchUnreadSummary(supabase: DataSupabaseClient) {
  return callRpc<UnreadSummary | null>(
    supabase,
    "unread_notification_summary",
    undefined,
    "Não foi possível carregar as notificações.",
  ).then((summary) => ({ total: Number(summary?.total) || 0, clubs: summary?.clubs || {} }));
}

export function markNotificationsRead(supabase: DataSupabaseClient, ids?: string[]) {
  return callRpc<number>(
    supabase,
    "mark_notifications_read",
    ids ? { ids } : undefined,
    "Não foi possível marcar como lida. Tente novamente.",
  );
}

export function groupByDay(notifications: readonly UserNotification[], now = new Date()) {
  const groups: Array<{ key: string; heading: string; items: UserNotification[] }> = [];
  for (const notification of notifications) {
    const key = dayKey(notification.created_at);
    const group = groups[groups.length - 1];
    if (group?.key === key) group.items.push(notification);
    else groups.push({ key, heading: formatDayHeading(notification.created_at, now), items: [notification] });
  }
  return groups;
}

export function notificationHref(notification: UserNotification) {
  const href = notification.href;
  if (typeof href === "string" && href.startsWith("/") && !href.startsWith("//")) return href;
  return notification.payload.club_slug ? `/c/${notification.payload.club_slug}` : "/atividade";
}

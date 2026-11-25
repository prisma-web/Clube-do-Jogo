import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  isNotificationKind,
  notificationText,
  type NotificationKind,
  type UserNotification,
} from "@clube-do-jogo/domain/notifications";
import { callRpc } from "./club-rpc";
import { dayKey, formatDayHeading, formatEventDate } from "./when";

export type { NotificationKind, UserNotification };

/** Cache key of the notification list (account-wide: the same on every club). */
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
  return (data || []) as UserNotification[];
}

export function fetchUnreadSummary(supabase: DataSupabaseClient) {
  return callRpc<UnreadSummary | null>(
    supabase,
    "unread_notification_summary",
    undefined,
    "Não foi possível carregar as notificações.",
  ).then((summary) => ({ total: Number(summary?.total) || 0, clubs: summary?.clubs || {} }));
}

/** Marks the given notifications as read, or all of them when `ids` is omitted. Returns how many changed. */
export function markNotificationsRead(supabase: DataSupabaseClient, ids?: string[]) {
  return callRpc<number>(
    supabase,
    "mark_notifications_read",
    ids ? { ids } : undefined,
    "Não foi possível marcar como lida. Tente novamente.",
  );
}

/** Notifications grouped by calendar day, newest day first. */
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

/** The main line of a notification. Unknown kinds (a newer backend) get a neutral sentence. */
export function notificationTitle(notification: UserNotification) {
  return isNotificationKind(notification.kind) ? notificationText(notification) : "Novidade no clube";
}

/** The second line: what was said, when the meeting is, or why it was cancelled; then the club. */
export function notificationDetail(notification: UserNotification) {
  const { payload, kind } = notification;
  const parts: string[] = [];
  if (kind.startsWith("message_")) {
    if (payload.preview) parts.push(`“${payload.preview}”`);
    else if (payload.title) parts.push(String(payload.title));
  } else if (kind === "meeting_cancelled") {
    if (payload.reason) parts.push(String(payload.reason));
  } else if (kind.startsWith("meeting_")) {
    if (payload.starts_at) parts.push(formatEventDate(payload.starts_at));
    if (payload.location_name) parts.push(String(payload.location_name));
  }
  if (payload.club_name) parts.push(String(payload.club_name));
  return parts.join(" · ");
}

/** In-app destination. Only same-site paths are followed; anything else falls back to the club or the list. */
export function notificationHref(notification: UserNotification) {
  const href = notification.href;
  if (typeof href === "string" && href.startsWith("/") && !href.startsWith("//")) return href;
  return notification.payload.club_slug ? `/c/${notification.payload.club_slug}` : "/atividade";
}

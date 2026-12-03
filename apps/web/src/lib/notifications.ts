import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  type NotificationKind,
  type UserNotification,
} from "@clube-do-jogo/domain/notifications";
import type { AvatarCrop } from "./types";
import { callRpc } from "./club-rpc";
import { dayKey, formatDayHeading } from "./when";

export type { NotificationKind, UserNotification };

export const NOTIFICATIONS_KEY = "notifications";
export const NOTIFICATIONS_PAGE = 60;

export interface NotificationEntry extends UserNotification {
  actor?: { avatar_url: string | null; avatar_crop: AvatarCrop | null };
  cover?: string | null;
}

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
  return withImages(supabase, (data || []) as UserNotification[]);
}

async function withImages(supabase: DataSupabaseClient, notifications: UserNotification[]): Promise<NotificationEntry[]> {
  const ids = (values: Array<string | null | undefined>) => [...new Set(values.filter((id): id is string => Boolean(id)))];
  const people = ids(notifications.map((item) => item.actor_id));
  const games = ids(notifications.map((item) => item.payload.game_id));
  const [actors, covers] = await Promise.all([
    people.length ? supabase.from("profiles").select("id,avatar_url,avatar_crop").in("id", people) : null,
    games.length ? supabase.from("games").select("id,image_url").in("id", games) : null,
  ]);
  const actorOf = new Map(actors?.data?.map((person) => [person.id, person as typeof person & { avatar_crop: AvatarCrop | null }]));
  const coverOf = new Map(covers?.data?.map((game) => [game.id, game.image_url]));
  return notifications.map((item) => ({
    ...item,
    actor: actorOf.get(item.actor_id ?? ""),
    cover: coverOf.get(item.payload.game_id ?? ""),
  }));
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

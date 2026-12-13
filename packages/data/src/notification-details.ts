import { notificationMeetingId, withCurrentMeetingLabels, type AvatarCrop, type UserNotification } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';

export interface NotificationEntry extends UserNotification {
  actor?: { avatar_url: string | null; avatar_crop: AvatarCrop | null };
  cover?: string | null;
}

const distinct = (values: Array<string | null | undefined>) => [...new Set(values.filter((id): id is string => Boolean(id)))];

export async function withNotificationDetails(supabase: DataSupabaseClient, notifications: readonly UserNotification[]): Promise<NotificationEntry[]> {
  const people = distinct(notifications.map(item => item.actor_id));
  const games = distinct(notifications.map(item => item.payload.game_id));
  const meetings = distinct(notifications.map(notificationMeetingId));
  const [actors, covers, labels] = await Promise.all([
    people.length ? supabase.from('profiles').select('id,avatar_url,avatar_crop').in('id', people) : null,
    games.length ? supabase.from('games').select('id,image_url').in('id', games) : null,
    meetings.length
      ? supabase.from('club_meetings').select('id,label:meeting_label').in('id', meetings).overrideTypes<Array<{ id: string; label: string }>, { merge: false }>()
      : null,
  ]);
  const actorOf = new Map(actors?.data?.map(row => [row.id, { avatar_url: row.avatar_url, avatar_crop: row.avatar_crop as AvatarCrop | null }]));
  const coverOf = new Map(covers?.data?.map(row => [row.id, row.image_url]));
  const labelOf = new Map(labels?.data?.map(row => [row.id, row.label]));
  return withCurrentMeetingLabels(notifications, labelOf).map(item => ({
    ...item,
    actor: actorOf.get(item.actor_id ?? ''),
    cover: coverOf.get(item.payload.game_id ?? ''),
  }));
}

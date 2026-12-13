import type { AvatarCrop, UserNotification } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';

export interface NotificationEntry extends UserNotification {
  actor?: { avatar_url: string | null; avatar_crop: AvatarCrop | null };
  cover?: string | null;
}

const distinct = (values: Array<string | null | undefined>) => [...new Set(values.filter((id): id is string => Boolean(id)))];

export async function withNotificationImages(supabase: DataSupabaseClient, notifications: readonly UserNotification[]): Promise<NotificationEntry[]> {
  const people = distinct(notifications.map(item => item.actor_id));
  const games = distinct(notifications.map(item => item.payload.game_id));
  const [actors, covers] = await Promise.all([
    people.length ? supabase.from('profiles').select('id,avatar_url,avatar_crop').in('id', people) : null,
    games.length ? supabase.from('games').select('id,image_url').in('id', games) : null,
  ]);
  const actorOf = new Map(actors?.data?.map(row => [row.id, { avatar_url: row.avatar_url, avatar_crop: row.avatar_crop as AvatarCrop | null }]));
  const coverOf = new Map(covers?.data?.map(row => [row.id, row.image_url]));
  return notifications.map(item => ({ ...item, actor: actorOf.get(item.actor_id ?? ''), cover: coverOf.get(item.payload.game_id ?? '') }));
}

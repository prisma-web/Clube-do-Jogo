import { notificationCard, type AvatarCrop, type UserNotification } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';

export interface NotificationMedia {
  people: Record<string, { avatar_url: string | null; avatar_crop: AvatarCrop | null }>;
  covers: Record<string, string | null>;
}

export async function fetchNotificationMedia(
  supabase: DataSupabaseClient,
  notifications: ReadonlyArray<Pick<UserNotification, 'kind' | 'payload' | 'actor_id'>>,
): Promise<NotificationMedia> {
  const userIds = new Set<string>();
  const gameIds = new Set<string>();
  for (const notification of notifications) {
    const { lead } = notificationCard(notification);
    if (lead.kind === 'person' && lead.userId) userIds.add(lead.userId);
    if (lead.kind === 'game' && lead.gameId) gameIds.add(lead.gameId);
  }
  const [people, games] = await Promise.all([
    userIds.size ? supabase.from('profiles').select('id,avatar_url,avatar_crop').in('id', [...userIds]) : null,
    gameIds.size ? supabase.from('games').select('id,image_url').in('id', [...gameIds]) : null,
  ]);
  if (people?.error) throw people.error;
  if (games?.error) throw games.error;
  return {
    people: Object.fromEntries((people?.data ?? []).map(row => [row.id, { avatar_url: row.avatar_url, avatar_crop: row.avatar_crop as AvatarCrop | null }])),
    covers: Object.fromEntries((games?.data ?? []).map(row => [row.id, row.image_url])),
  };
}

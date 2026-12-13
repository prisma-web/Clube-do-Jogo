import { notificationCenterLabels, type UserNotification } from '@clube-do-jogo/domain';
import { withDataErrors } from './errors';
import { withNotificationDetails, type NotificationEntry } from './notification-details';
import { createSupabaseDataPort, type DataPort, type RealtimePort } from './port';
import type { DataSupabaseClient } from './supabase';

export const NOTIFICATIONS_PAGE = 60;

export interface UnreadSummary {
  total: number;
  clubs: Record<string, number>;
}

export function fetchNotifications(supabase: DataSupabaseClient, limit = NOTIFICATIONS_PAGE): Promise<NotificationEntry[]> {
  return withDataErrors('ler notificações', notificationCenterLabels.loadFailed, async () => {
    const { data, error } = await supabase
      .from('user_notifications')
      .select('id,user_id,club_id,kind,actor_id,payload,href,read_at,created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return withNotificationDetails(supabase, (data || []) as UserNotification[]);
  });
}

export function parseUnreadSummary(value: unknown): UnreadSummary {
  const summary = (value || {}) as { total?: unknown; clubs?: Record<string, unknown> };
  const clubs: Record<string, number> = {};
  for (const [clubId, count] of Object.entries(summary.clubs || {})) if (Number(count) > 0) clubs[clubId] = Number(count);
  return { total: Number(summary.total) || 0, clubs };
}

export function fetchUnreadSummary(supabase: DataSupabaseClient): Promise<UnreadSummary> {
  return withDataErrors('ler notificações não lidas', notificationCenterLabels.loadFailed, async () => {
    const { data, error } = await supabase.rpc('unread_notification_summary');
    if (error) throw error;
    return parseUnreadSummary(data);
  });
}

export function markNotificationsRead(supabase: DataSupabaseClient, ids?: string[]): Promise<number> {
  return withDataErrors('marcar notificações como lidas', ids ? notificationCenterLabels.markOneFailed : notificationCenterLabels.markAllFailed, async () => {
    const { data, error } = await supabase.rpc('mark_notifications_read', ids ? { ids } : {});
    if (error) throw error;
    return Number(data) || 0;
  });
}

export function markNotificationsUnread(supabase: DataSupabaseClient, ids: readonly string[]): Promise<void> {
  return withDataErrors('desfazer leitura de notificações', notificationCenterLabels.undoFailed, async () => {
    const { error } = await supabase.from('user_notifications').update({ read_at: null }).in('id', [...ids]);
    if (error) throw error;
  });
}

function realtimeOf(source: DataSupabaseClient | DataPort | RealtimePort): RealtimePort {
  if ('watch' in source && typeof source.watch === 'function') return source;
  if ('realtime' in source && source.realtime && 'watch' in source.realtime && typeof source.realtime.watch === 'function') return source.realtime;
  return createSupabaseDataPort(source as DataSupabaseClient).realtime;
}

export function watchNotifications(
  source: DataSupabaseClient | DataPort | RealtimePort,
  userId: string,
  onChange: () => void,
  onStatus?: (status: string) => void,
): () => void {
  return realtimeOf(source).watch([{ event: '*', table: 'user_notifications', filter: `user_id=eq.${userId}` }], { onChange, onStatus });
}

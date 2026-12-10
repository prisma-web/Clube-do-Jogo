import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { uniqueTopic } from '@clube-do-jogo/data';
import { keys } from './keys';
import { account, useClientSession } from './session';

export interface NotificationBadges {
  total: number;
  byClub: Record<string, number>;
}

const EMPTY: NotificationBadges = { total: 0, byClub: {} };

function toBadges(data: unknown): NotificationBadges {
  const summary = (data ?? {}) as { total?: unknown; clubs?: Record<string, unknown> };
  const byClub: Record<string, number> = {};
  for (const [clubId, count] of Object.entries(summary.clubs ?? {})) if (Number(count) > 0) byClub[clubId] = Number(count);
  return { total: Number(summary.total) || 0, byClub };
}

export function useNotificationBadges(): NotificationBadges {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { ready, userId, isDemo, sessionEpoch } = session;
  const live = ready && Boolean(userId) && !isDemo;
  const query = useQuery({
    queryKey: keys.notificationBadges(session),
    enabled: live,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await account(session).rpc('unread_notification_summary');
      if (error) throw error;
      return toBadges(data);
    },
  });
  useEffect(() => {
    if (!live || !userId) return;
    const supabase = session.supabase();
    if (!supabase) return;
    const queryKey = keys.notificationBadges({ sessionEpoch, userId, isDemo });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(uniqueTopic(`my-notifications:${userId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${userId}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey }), 150);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [live, userId, isDemo, sessionEpoch, session, queryClient]);
  return query.data ?? EMPTY;
}

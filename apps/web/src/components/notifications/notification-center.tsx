"use client";

import { useEffect, useMemo } from "react";
import {
  AtSign,
  Bell,
  BellRing,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  CornerUpLeft,
  Gamepad2,
  MessageCircle,
  Trophy,
  UserPlus,
} from "lucide-react";
import Link from "@/components/app-link";
import { useClub } from "@/components/club-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  adjustNotificationBadges,
  clearNotificationBadges,
  onNotificationsChanged,
  refreshNotificationBadges,
} from "@/hooks/use-notification-badges";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { errorText } from "@/lib/club-rpc";
import {
  NOTIFICATIONS_KEY,
  fetchNotifications,
  groupByDay,
  markNotificationsRead,
  notificationDetail,
  notificationHref,
  notificationTitle,
  type UserNotification,
} from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";
import { formatClock, formatRelative } from "@/lib/when";
import { cn } from "@/lib/utils";

const ICONS: Record<string, typeof Bell> = {
  meeting_proposed: CalendarDays,
  meeting_created: CalendarDays,
  meeting_scheduled: CalendarCheck2,
  meeting_changed: CalendarClock,
  meeting_cancelled: CalendarX2,
  meeting_rsvp_reminder: BellRing,
  meeting_reminder: BellRing,
  message_reply: CornerUpLeft,
  message_mention: AtSign,
  message_new: MessageCircle,
  cycle_started: Gamepad2,
  invite_accepted: UserPlus,
  ranking_leader: Trophy,
  vote_threshold: Trophy,
};

function NotificationsSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando notificações">
      {[3, 2].map((rows, section) => (
        <div key={section}>
          <Skeleton className="mb-2 ml-4 h-4 w-20" />
          <div className="card divide-y divide-separator overflow-hidden">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex h-[4.5rem] items-center gap-3 px-4">
                <Skeleton className="size-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Where a notification leads; a message of a meeting opens that meeting's conversation tab. */
function destination(notification: UserNotification) {
  const href = notificationHref(notification);
  const meetingMessage = notification.kind.startsWith("message_") && notification.payload.thread_kind === "meeting";
  return meetingMessage && !href.includes("?") ? `${href}?aba=conversa` : href;
}

/**
 * The notification list: grouped by day, unread ones marked with a dot (and a "não lida" label for screen
 * readers). Opening one marks it as read and goes to its destination; "Marcar todas como lidas" can be undone.
 */
export function NotificationCenter() {
  const { accountId } = useClub();
  const toast = useToast();
  const supabase = useMemo(() => createClient(), []);
  const query = useStaleQuery<UserNotification[]>(
    NOTIFICATIONS_KEY,
    () => fetchNotifications(supabase),
    Boolean(accountId),
    {
      staleTime: 0,
      persist: true,
      isEmpty: (items) => items.length === 0,
    },
  );
  const { refresh, setData } = query;
  // The shell already listens to this account's notifications: reuse its signal instead of a second channel.
  useEffect(() => onNotificationsChanged(() => void refresh()), [refresh]);

  const unread = (query.data || []).filter((notification) => !notification.read_at);

  const markOpened = (notification: UserNotification) => {
    if (notification.read_at) return;
    const readAt = new Date().toISOString();
    setData((current) =>
      (current || []).map((item) => (item.id === notification.id ? { ...item, read_at: readAt } : item)),
    );
    adjustNotificationBadges([{ clubId: notification.club_id, delta: -1 }]);
    // Not awaited: the navigation does not wait for it, and the badge's real count follows by realtime.
    void markNotificationsRead(supabase, [notification.id]).catch(() => refreshNotificationBadges());
  };

  const markAll = async () => {
    const targets = unread;
    if (!targets.length) return;
    const ids = new Set(targets.map((notification) => notification.id));
    const readAt = new Date().toISOString();
    setData((current) => (current || []).map((item) => (ids.has(item.id) ? { ...item, read_at: readAt } : item)));
    clearNotificationBadges();
    const restore = () => {
      setData((current) => (current || []).map((item) => (ids.has(item.id) ? { ...item, read_at: null } : item)));
      adjustNotificationBadges(targets.map((notification) => ({ clubId: notification.club_id, delta: 1 })));
    };
    try {
      // Without ids the server marks everything, including unread ones older than this page.
      await markNotificationsRead(supabase);
      toast.show({
        message: "Tudo marcado como lido",
        undo: async () => {
          restore();
          const { error } = await supabase
            .from("user_notifications")
            .update({ read_at: null })
            .in("id", [...ids]);
          if (error) toast.show({ message: "Não foi possível desfazer.", tone: "error" });
          refreshNotificationBadges();
          void refresh();
        },
      });
    } catch (error) {
      restore();
      refreshNotificationBadges();
      toast.show({ message: errorText(error, "Não foi possível marcar como lidas."), tone: "error" });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-1">
        <p className="tabular whitespace-nowrap text-subhead text-label-2" aria-live="polite">
          {query.data === undefined
            ? " "
            : unread.length === 0
              ? "Tudo lido"
              : unread.length === 1
                ? "1 não lida"
                : `${unread.length} não lidas`}
        </p>
        <Button variant="plain" size="sm" className="px-2" disabled={!unread.length} onClick={() => void markAll()}>
          Marcar todas como lidas
        </Button>
      </div>
      <div className="min-h-[50svh]">
        <QueryState
          query={query}
          skeleton={<NotificationsSkeleton />}
          errorTitle="Não foi possível carregar as notificações"
          empty={
            <EmptyState
              icon={<Bell />}
              title="Nenhuma notificação"
              message="Encontros, respostas, menções e novidades dos seus clubes aparecem aqui."
            />
          }
        >
          {(items) => (
            <div className="space-y-6">
              {groupByDay(items).map((group) => (
                <section key={group.key} aria-label={group.heading}>
                  <h2 className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">
                    {group.heading}
                  </h2>
                  <div className="card overflow-hidden">
                    <ul className="divide-y divide-separator">
                      {group.items.map((notification) => {
                        const Icon = ICONS[notification.kind] || Bell;
                        const isUnread = !notification.read_at;
                        const detail = notificationDetail(notification);
                        return (
                          <li key={notification.id}>
                            {/* A link (it navigates): opening marks it as read on the way. */}
                            <Link
                              href={destination(notification)}
                              onClick={() => markOpened(notification)}
                              className="flex min-h-[4.5rem] w-full items-center gap-3 py-2.5 pl-2 pr-4 text-left transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3"
                            >
                              {/* The dot keeps its space when read, so the row does not shift on open. */}
                              <span className="grid w-3 shrink-0 place-items-center">
                                {isUnread && <span className="size-2.5 rounded-full bg-accent" aria-hidden />}
                              </span>
                              <span
                                className={cn(
                                  "grid size-9 shrink-0 place-items-center rounded-full",
                                  isUnread ? "bg-accent-soft text-accent-text" : "bg-fill-3 text-label-2",
                                )}
                              >
                                <Icon aria-hidden className="size-[1.15rem]" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span
                                  className={cn(
                                    "line-clamp-2 text-body text-label [overflow-wrap:anywhere]",
                                    isUnread && "font-semibold",
                                  )}
                                >
                                  {isUnread && <span className="sr-only">Não lida: </span>}
                                  {notificationTitle(notification)}
                                </span>
                                {detail && (
                                  <span className="mt-0.5 line-clamp-2 text-subhead text-label-2 [overflow-wrap:anywhere]">
                                    {detail}
                                  </span>
                                )}
                              </span>
                              <time
                                dateTime={notification.created_at}
                                className="tabular shrink-0 self-start pt-0.5 text-caption text-label-2"
                              >
                                {group.heading === "Hoje"
                                  ? formatRelative(notification.created_at)
                                  : formatClock(notification.created_at)}
                              </time>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              ))}
            </div>
          )}
        </QueryState>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo } from "react";
import { Bell } from "lucide-react";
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
  fetchNotifications,
  groupByDay,
  markNotificationsRead,
  notificationHref,
  type NotificationEntry,
} from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { FollowRequests } from "./follow-requests";
import { NotificationRow } from "./notification-row";
import { queryKeys } from "@clube-do-jogo/data";

function NotificationsSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando notificações">
      {[3, 2].map((rows, section) => (
        <div key={section}>
          <Skeleton className="mb-2 ml-4 h-4 w-20" />
          <div className="card divide-y divide-separator overflow-hidden">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex h-[4.5rem] items-center gap-3 px-3">
                <Skeleton className="size-11 rounded-full" />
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

function destination(notification: NotificationEntry) {
  const href = notificationHref(notification);
  const meetingMessage = notification.kind.startsWith("message_") && notification.payload.thread_kind === "meeting";
  return meetingMessage && !href.includes("?") ? `${href}?aba=conversa` : href;
}

export function NotificationCenter() {
  const { accountId, clubs } = useClub();
  const toast = useToast();
  const supabase = useMemo(() => createClient(), []);
  const query = useStaleQuery<NotificationEntry[]>(
    queryKeys.notifications,
    () => fetchNotifications(supabase),
    Boolean(accountId),
    {
      staleTime: 0,
      persist: true,
      isEmpty: (items) => items.every((item) => item.kind === "follow_request"),
    },
  );
  const { refresh, setData } = query;
  useEffect(() => onNotificationsChanged(() => void refresh()), [refresh]);

  const unread = (query.data || []).filter((notification) => !notification.read_at);
  const requests = (query.data || []).filter((notification) => notification.kind === "follow_request").length;

  const markOpened = (notification: NotificationEntry) => {
    if (notification.read_at) return;
    const readAt = new Date().toISOString();
    setData((current) =>
      (current || []).map((item) => (item.id === notification.id ? { ...item, read_at: readAt } : item)),
    );
    adjustNotificationBadges([{ clubId: notification.club_id, delta: -1 }]);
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
        <Button variant="plain" size="sm" className={cn("px-2", !unread.length && "invisible")} onClick={() => void markAll()}>
          Marcar todas como lidas
        </Button>
      </div>
      <div className="min-h-[50svh] space-y-6">
        <FollowRequests revision={requests} onAnswered={() => void refresh()} />
        <QueryState
          query={query}
          skeleton={<NotificationsSkeleton />}
          errorTitle="Não foi possível carregar as notificações"
          empty={
            requests === 0 && (
              <EmptyState
                icon={<Bell />}
                title="Nenhuma notificação"
                message="Encontros, respostas, menções e novidades dos seus clubes aparecem aqui."
              />
            )
          }
        >
          {(items) => (
            <div className="space-y-6">
              {groupByDay(items.filter((item) => item.kind !== "follow_request")).map((group) => (
                <section key={group.key} aria-label={group.heading}>
                  <h2 className="list-title mb-1.5 px-3">
                    {group.heading}
                  </h2>
                  <div className="card overflow-hidden">
                    <ul className="divide-y divide-separator">
                      {group.items.map((notification) => (
                        <NotificationRow
                          key={notification.id}
                          notification={notification}
                          href={destination(notification)}
                          today={group.heading === "Hoje"}
                          club={clubs.length > 1}
                          onOpen={() => markOpened(notification)}
                        />
                      ))}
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

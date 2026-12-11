"use client";

import { Bell } from "lucide-react";
import { useNotificationActions, useNotifications, useNotificationsLive } from "@clube-do-jogo/client";
import { useClub } from "@/components/club-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { FollowRequests } from "./follow-requests";
import { NotificationRow } from "./notification-row";
import {
  groupNotificationsByDay,
  notificationCenterLabels,
  notificationDestination,
  unreadNotificationsLabel,
} from "@clube-do-jogo/domain";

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

export function NotificationsScreen() {
  return (
    <Page>
      <PageHeader title="Notificações" back="/inicio" backLabel="Início" />
      <NotificationCenter />
    </Page>
  );
}

function NotificationCenter() {
  const { clubs } = useClub();
  const query = useNotifications();
  useNotificationsLive();
  const { markOpened, markAll } = useNotificationActions();

  const unread = (query.data || []).filter((notification) => !notification.read_at);
  const requests = (query.data || []).filter((notification) => notification.kind === "follow_request").length;

  return (
    <div className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-1">
        <p className="tabular whitespace-nowrap text-subhead text-label-2" aria-live="polite">
          {query.data === undefined ? " " : unreadNotificationsLabel(unread.length)}
        </p>
        <Button variant="plain" size="sm" className={cn("px-2", !unread.length && "invisible")} onClick={() => void markAll()}>
          {notificationCenterLabels.markAll}
        </Button>
      </div>
      <div className="min-h-[50svh] space-y-6">
        <FollowRequests />
        <QueryState
          query={query}
          skeleton={<NotificationsSkeleton />}
          errorTitle={notificationCenterLabels.errorTitle}
          isEmpty={(items) => items.every((item) => item.kind === "follow_request")}
          empty={
            requests === 0 && (
              <EmptyState
                icon={<Bell />}
                title={notificationCenterLabels.emptyTitle}
                message={notificationCenterLabels.emptyMessage}
              />
            )
          }
        >
          {(items) => (
            <div className="space-y-6">
              {groupNotificationsByDay(items.filter((item) => item.kind !== "follow_request")).map((group) => (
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
                          href={notificationDestination(notification)}
                          today={group.today}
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

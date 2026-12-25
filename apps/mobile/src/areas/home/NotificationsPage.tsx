import { memo, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { isNewNotification, keys, useAnswerFollowRequest, useClientSession, useFollowRequests, useNotificationActions, useNotifications, useNotificationsLive, useReadOnOpen } from '@clube-do-jogo/client';
import type { FollowRequest, NotificationEntry } from '@clube-do-jogo/data';
import { followRequestLabels, gameHref, groupNotificationsByDay, notificationCard, notificationCenterLabels, notificationDestination, notificationTime, unreadNotificationsLabel, type NotificationKind, linkPath } from '@clube-do-jogo/domain';
import { formatWeekdayTime } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { Bubble } from '@/ui/badges';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { Card, ListTitle } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { ScreenList } from '@/ui/screen';
import { DateTile } from '@/ui/date-tile';

const ICONS: Partial<Record<NotificationKind, IconName>> = {
  meeting_proposed: 'calendar-days',
  meeting_created: 'calendar-days',
  meeting_scheduled: 'calendar-days',
  meeting_changed: 'calendar-clock',
  meeting_cancelled: 'calendar-days',
  meeting_rsvp_reminder: 'bell-ring',
  meeting_reminder: 'bell-ring',
  message_reply: 'corner-up-left',
  message_mention: 'at-sign',
  message_new: 'message-circle',
  cycle_started: 'gamepad-2',
  invite_accepted: 'user-plus',
  follow_accepted: 'user-plus',
  votes_revealed: 'eye',
  ranking_leader: 'trophy',
  vote_threshold: 'trophy',
};

function Leading({ notification, startsAt, onOpen }: { notification: NotificationEntry; startsAt: string | null; onOpen: () => void }) {
  const { kind, actor, payload, cover } = notification;
  if (startsAt) return <DateTile date={startsAt} small />;
  if (cover) {
    const gameId = payload.game_id;
    return (
      <Poster
        src={cover}
        title={payload.game_title || ''}
        thumb
        width={44}
        onPress={
          gameId
            ? () => {
                onOpen();
                go(gameHref({ id: gameId }));
              }
            : undefined
        }
      />
    );
  }
  if (actor && (kind.startsWith('message_') || kind === 'invite_accepted' || kind === 'follow_accepted')) return <Avatar src={actor.avatar_url} crop={actor.avatar_crop} name={payload.actor_name} size={44} />;
  return (
    <View className="size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft">
      <Icon name={ICONS[kind] ?? 'bell'} size={22} color="accent-text" />
    </View>
  );
}

function Fact({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View className="min-w-0 flex-row items-start gap-1.5">
      <View className="mt-[3px]">
        <Icon name={icon} size={14} color="label-2" />
      </View>
      <Text className="min-w-0 shrink text-subhead text-label-2">{children}</Text>
    </View>
  );
}

const NotificationRow = memo(function NotificationRow({ notification, today, club, isNew, onOpen: openWith }: { notification: NotificationEntry; today: boolean; club: boolean; isNew: boolean; onOpen: (notification: NotificationEntry) => void }) {
  const onOpen = () => openWith(notification);
  const card = notificationCard(notification);
  const unread = isNew;
  const clubName = club && notification.payload.club_name;
  const open = () => {
    onOpen();
    go(notificationDestination(notification));
  };
  return (
    <Press feedback="row" label={`${unread ? 'Não lida: ' : ''}${card.title}`} onPress={open} className="min-h-[4.25rem] flex-row items-center gap-3 px-3 py-2.5">
      <Leading notification={notification} startsAt={card.startsAt} onOpen={onOpen} />
      <View className="min-w-0 flex-1">
        <View className="flex-row items-baseline gap-2">
          <Text className={`min-w-0 flex-1 text-callout text-label ${unread ? 'font-semibold' : 'font-medium'}`}>{card.title}</Text>
          <Text className="tabular shrink-0 text-caption text-label-2">{notificationTime(notification.created_at, today)}</Text>
          {unread ? <View className="size-2 shrink-0 self-center rounded-full bg-accent" /> : null}
        </View>
        {card.subject ? <Text className="text-subhead text-label-2">{card.subject}</Text> : null}
        {card.startsAt || card.place ? (
          <View className="mt-0.5 flex-row flex-wrap gap-x-3 gap-y-0.5">
            {card.startsAt ? <Fact icon="clock">{formatWeekdayTime(card.startsAt)}</Fact> : null}
            {card.place ? <Fact icon={notification.payload.location_name ? 'map-pin' : 'video'}>{card.place}</Fact> : null}
          </View>
        ) : null}
        {card.quote ? (
          <Bubble className="mt-1.5 self-start">
            <Text numberOfLines={3} className="text-subhead text-label">
              {card.quote}
            </Text>
          </Bubble>
        ) : null}
        {clubName ? (
          <Text numberOfLines={1} className="mt-1 text-caption text-label-2">
            {clubName}
          </Text>
        ) : null}
      </View>
    </Press>
  );
});

const RequestRow = memo(function RequestRow({ person, answer }: { person: FollowRequest; answer: (person: FollowRequest, accept: boolean) => unknown }) {
  return (
    <View className="min-h-[4.25rem] flex-row gap-3 px-3 py-2.5">
      <Press feedback="scale" label={person.name} onPress={() => go(linkPath('perfil', person))} className="self-start">
        <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={44} />
      </Press>
      <View className="min-w-0 flex-1 gap-2">
        <View>
          <Text numberOfLines={1} className="text-callout font-medium text-label" onPress={() => go(linkPath('perfil', person))}>
            {person.name}
          </Text>
          {person.bio ? (
            <Text numberOfLines={1} className="text-footnote text-label-2">
              {person.bio}
            </Text>
          ) : null}
        </View>
        <View className="flex-row gap-2">
          <Button grow={1} size="sm" variant="gray" label={`${followRequestLabels.refuse} pedido de ${person.name}`} title={followRequestLabels.refuse} onPress={() => void answer(person, false)} />
          <Button grow={1} size="sm" label={`${followRequestLabels.accept} pedido de ${person.name}`} title={followRequestLabels.accept} onPress={() => void answer(person, true)} />
        </View>
      </View>
    </View>
  );
});

function NotificationsSkeleton() {
  return (
    <View accessibilityLabel="Carregando notificações" className="gap-6">
      {[3, 2].map((rows, section) => (
        <View key={section}>
          <View className="mb-1.5 ml-4 h-6 justify-center">
            <Skeleton className="h-4 w-20" />
          </View>
          <Card>
            {Array.from({ length: rows }, (_, index) => (
              <View key={index}>
                {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
                <View className="h-[68px] flex-row items-center gap-3 px-3">
                  <Skeleton className="size-11 rounded-full" />
                  <View className="flex-1 gap-2">
                    <Skeleton className="h-4 w-3/5" />
                    <Skeleton className="h-3 w-4/5" />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </View>
  );
}

type NotificationItem =
  | { type: 'title'; key: string; label: string; first: boolean }
  | { type: 'request'; key: string; person: FollowRequest; first: boolean; last: boolean }
  | { type: 'notification'; key: string; notification: NotificationEntry; today: boolean; first: boolean; last: boolean };

function notificationItems(requests: readonly FollowRequest[], notifications: readonly NotificationEntry[]): NotificationItem[] {
  const items: NotificationItem[] = [];
  if (requests.length) {
    items.push({ type: 'title', key: 'requests', label: followRequestLabels.title, first: true });
    requests.forEach((person, index) => items.push({ type: 'request', key: `request:${person.id}`, person, first: index === 0, last: index === requests.length - 1 }));
  }
  for (const group of groupNotificationsByDay(notifications.filter((item) => item.kind !== 'follow_request'))) {
    items.push({ type: 'title', key: `day:${group.key}`, label: group.heading, first: items.length === 0 });
    group.items.forEach((notification, index) => items.push({ type: 'notification', key: notification.id, notification, today: group.today, first: index === 0, last: index === group.items.length - 1 }));
  }
  return items;
}

const notificationKey = (item: NotificationItem) => item.key;
const notificationType = (item: NotificationItem) => item.type;

export function NotificationsPage() {
  const { clubs } = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  useNotificationsLive();
  const query = useNotifications();
  const requests = useFollowRequests().data;
  const answer = useAnswerFollowRequest();
  const { markOpened } = useNotificationActions();
  const notifications = query.data;
  const seen = useReadOnOpen(notifications, useIsFocused());
  const unread = (notifications ?? []).filter((item) => isNewNotification(seen, item)).length;
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.notifications(session) });
  const items = useMemo(() => notificationItems(requests ?? [], notifications ?? []), [requests, notifications]);
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const club = clubs.length > 1;
  const render = useCallback(
    ({ item }: { item: NotificationItem }) => {
      if (item.type === 'title')
        return (
          <View accessibilityRole="header" style={{ paddingTop: item.first ? 0 : 24 }}>
            <ListTitle>{item.label}</ListTitle>
          </View>
        );
      return (
        <CardRow look={{ color, radius, edge }} first={item.first} last={item.last} separator="full">
          {item.type === 'request' ? <RequestRow person={item.person} answer={answer} /> : <NotificationRow notification={item.notification} today={item.today} club={club} isNew={isNewNotification(seen, item.notification)} onOpen={markOpened} />}
        </CardRow>
      );
    },
    [color, radius, edge, answer, club, seen, markOpened],
  );
  return (
    <ScreenList
      bar={{ title: notificationCenterLabels.title, back: '/inicio' }}
      onRefresh={refresh}
      data={items}
      renderItem={render}
      keyExtractor={notificationKey}
      getItemType={notificationType}
      header={
        <View className="-mt-3 min-h-11 flex-row items-center gap-x-3 px-1">
          <Text accessibilityLiveRegion="polite" className="tabular text-subhead text-label-2">
            {notifications === undefined ? ' ' : unreadNotificationsLabel(unread)}
          </Text>
        </View>
      }
      ListEmptyComponent={
        <QueryState
          query={query}
          skeleton={<NotificationsSkeleton />}
          errorTitle={notificationCenterLabels.errorTitle}
          isEmpty={(data) => data.every((item) => item.kind === 'follow_request')}
          empty={<EmptyState icon="bell" title={notificationCenterLabels.emptyTitle} message={notificationCenterLabels.emptyMessage} />}
        >
          {() => null}
        </QueryState>
      }
    />
  );
}

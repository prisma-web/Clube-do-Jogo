import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import {
  answerFollowRequest,
  fetchFollowRequests,
  fetchNotifications,
  fetchUnreadSummary,
  markNotificationsRead,
  removeFollower,
  watchNotifications,
  type DataPort,
  type FollowRequest,
  type NotificationEntry,
  type RealtimePort,
  type UnreadSummary,
} from '@clube-do-jogo/data';
import { diaryErrorMessage, followerRemovedLabel, followRequestLabels } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { patchQuery, writeQuery } from './query-cache';
import { account, useClientSession, type ClientSession } from './session';

const EMPTY_SUMMARY: UnreadSummary = { total: 0, clubs: {} };
export const UNREAD_POLL_MS = 5 * 60_000;
export const SLEEPY_UNREAD_POLL = { minMs: 10 * 60_000, maxMs: 60 * 60_000 } as const;
export const LIVE_REFRESH_DEBOUNCE_MS = 150;

const live = new Map<string, { count: number; stop: () => void }>();
const connected = new Set<string>();
const downSince = new Map<string, number>();
const connectionListeners = new Set<() => void>();

export function notificationsLiveId(session: Pick<ClientSession, 'sessionEpoch' | 'userId'>): string {
  return `${session.sessionEpoch}:${session.userId ?? ''}`;
}

function setConnected(id: string, value: boolean) {
  if (connected.has(id) === value) return;
  if (value) downSince.delete(id);
  else downSince.set(id, Date.now());
  if (value) connected.add(id);
  else connected.delete(id);
  for (const listener of [...connectionListeners]) listener();
}

export function subscribeNotificationsLive(listener: () => void): () => void {
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}

export function isNotificationsLive(id: string): boolean {
  return connected.has(id);
}

export function unreadSummaryRefetchInterval(liveConnected: boolean): number | false {
  return liveConnected ? false : UNREAD_POLL_MS;
}

type ReadTimes = { state: Pick<Query['state'], 'dataUpdatedAt' | 'errorUpdatedAt'> };

export function unreadRefetchInterval(id: string, port: Pick<DataPort, 'databaseSleeps'> | null): number | false | ((query: ReadTimes) => number) {
  const steady = unreadSummaryRefetchInterval(isNotificationsLive(id));
  if (steady === false || !port?.databaseSleeps) return steady;
  return ({ state }) => {
    const lastRead = Math.max(state.dataUpdatedAt, state.errorUpdatedAt);
    const downFor = lastRead - (downSince.get(id) ?? lastRead);
    return Math.min(Math.max(downFor, SLEEPY_UNREAD_POLL.minMs), SLEEPY_UNREAD_POLL.maxMs);
  };
}

export function retainNotificationsLive(id: string, port: DataPort | RealtimePort, userId: string, refresh: () => void): () => void {
  const release = () => {
    const entry = live.get(id);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count > 0) return;
    live.delete(id);
    entry.stop();
  };
  const current = live.get(id);
  if (current) {
    current.count += 1;
    return release;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = true;
  let subscribed = false;
  const schedule = () => {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(refresh, LIVE_REFRESH_DEBOUNCE_MS);
  };
  const stop = watchNotifications(port, userId, schedule, (status) => {
    if (!active) return;
    if (status !== 'SUBSCRIBED') {
      subscribed = false;
      setConnected(id, false);
      return;
    }
    if (!subscribed) {
      subscribed = true;
      schedule();
    }
    setConnected(id, true);
  });
  downSince.set(id, Date.now());
  live.set(id, {
    count: 1,
    stop: () => {
      active = false;
      clearTimeout(timer);
      stop();
      setConnected(id, false);
      downSince.delete(id);
    },
  });
  return release;
}

function signedIn(session: ClientSession) {
  return session.ready && Boolean(session.userId) && !session.isDemo;
}

export function useNotifications() {
  const session = useClientSession();
  return useQuery<NotificationEntry[], Error>({
    queryKey: keys.notificationList(session),
    enabled: session.ready && Boolean(session.userId),
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchNotifications(account(session))),
    staleTime: 0,
  });
}

export function useUnreadSummary() {
  const session = useClientSession();
  const id = notificationsLiveId(session);
  const enabled = signedIn(session);
  useSyncExternalStore(subscribeNotificationsLive, () => isNotificationsLive(id), () => false);
  return useQuery<UnreadSummary, Error>({
    queryKey: keys.notificationSummary(session),
    enabled,
    queryFn: () => fetchUnreadSummary(account(session)),
    refetchInterval: unreadRefetchInterval(id, enabled ? session.dataPort(null) : null),
  });
}

export interface NotificationBadges {
  total: number;
  byClub: Record<string, number>;
  known: boolean;
}

export function useNotificationBadges(): NotificationBadges {
  useNotificationsLive();
  const data = useUnreadSummary().data;
  const summary = data ?? EMPTY_SUMMARY;
  return { total: summary.total, byClub: summary.clubs, known: data !== undefined };
}

export function createNotificationsReconciler(
  queryClient: QueryClient,
  scope: Pick<ClientSession, 'userId' | 'isDemo' | 'sessionEpoch'>,
  isActive: () => boolean = () => true,
): () => void {
  const queryKeys = [keys.notifications(scope), keys.followRequests(scope)];
  let running = false;
  let dirty = false;
  const run = async () => {
    if (!isActive()) return;
    if (running) {
      dirty = true;
      return;
    }
    running = true;
    const inFlight = queryKeys.some((queryKey) => queryClient.isFetching({ queryKey, type: 'active' }) > 0);
    try {
      await Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    } catch {
    } finally {
      running = false;
    }
    if (isActive() && (dirty || inFlight)) {
      dirty = false;
      void run();
    }
  };
  return () => {
    void run();
  };
}

export function useNotificationsLive() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const enabled = signedIn(session);
  const { userId, sessionEpoch, dataPort } = session;
  useEffect(() => {
    if (!enabled || !userId) return;
    const port = dataPort(null);
    if (!port) return;
    const scope = { userId, isDemo: false, sessionEpoch };
    const id = notificationsLiveId({ sessionEpoch, userId });
    return retainNotificationsLive(id, port, userId, createNotificationsReconciler(queryClient, scope, () => live.has(id)));
  }, [enabled, userId, sessionEpoch, dataPort, queryClient]);
}

function adjustSummary(summary: UnreadSummary | undefined, changes: ReadonlyArray<{ clubId: string | null; delta: number }>): UnreadSummary {
  const clubs = { ...(summary ?? EMPTY_SUMMARY).clubs };
  let total = (summary ?? EMPTY_SUMMARY).total;
  for (const { clubId, delta } of changes) {
    total = Math.max(0, total + delta);
    if (!clubId) continue;
    const next = Math.max(0, (clubs[clubId] || 0) + delta);
    if (next) clubs[clubId] = next;
    else delete clubs[clubId];
  }
  return { total, clubs };
}

export function useNotificationActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const listKey = keys.notificationList(session);
  const summaryKey = keys.notificationSummary(session);
  const setRead = (ids: ReadonlySet<string>, readAt: string | null) =>
    patchQuery<NotificationEntry[]>(queryClient, listKey, (current) => current.map((item) => (ids.has(item.id) ? { ...item, read_at: readAt } : item)));
  const refresh = () => void queryClient.invalidateQueries({ queryKey: keys.notifications(session) });

  const markOpened = (notification: NotificationEntry) => {
    if (notification.read_at || session.isDemo) return;
    setRead(new Set([notification.id]), new Date().toISOString());
    writeQuery<UnreadSummary>(queryClient, summaryKey, (summary) => adjustSummary(summary, [{ clubId: notification.club_id, delta: -1 }]));
    void markNotificationsRead(account(session), [notification.id]).then(refresh, refresh);
  };

  const markAllRead = async () => {
    const targets = (queryClient.getQueryData<NotificationEntry[]>(listKey) ?? []).filter((item) => !item.read_at);
    if (!targets.length || session.isDemo) return;
    const ids = new Set(targets.map((item) => item.id));
    const summary = queryClient.getQueryData<UnreadSummary>(summaryKey);
    setRead(ids, new Date().toISOString());
    writeQuery<UnreadSummary>(queryClient, summaryKey, EMPTY_SUMMARY);
    try {
      await markNotificationsRead(account(session));
    } catch {
      setRead(ids, null);
      writeQuery<UnreadSummary>(queryClient, summaryKey, summary ?? adjustSummary(undefined, targets.map((item) => ({ clubId: item.club_id, delta: 1 }))));
      refresh();
    }
  };

  return { markOpened, markAllRead };
}

export function addUnreadIds(seen: ReadonlySet<string>, items: readonly NotificationEntry[]): ReadonlySet<string> {
  let next: Set<string> | undefined;
  for (const item of items) if (!item.read_at && !seen.has(item.id)) (next ??= new Set(seen)).add(item.id);
  return next ?? seen;
}

export function isNewNotification(seen: ReadonlySet<string>, item: NotificationEntry): boolean {
  return !item.read_at || seen.has(item.id);
}

export function unattemptedUnread(items: readonly NotificationEntry[], attempted: ReadonlySet<string>): NotificationEntry[] {
  return items.filter((item) => !item.read_at && !attempted.has(item.id));
}

const NONE: ReadonlySet<string> = new Set();

export function useReadOnOpen(items: readonly NotificationEntry[] | undefined, active = true): ReadonlySet<string> {
  const session = useClientSession();
  const { markAllRead } = useNotificationActions();
  const [seen, setSeen] = useState<ReadonlySet<string>>(NONE);
  const attempted = useRef<ReadonlySet<string>>(NONE);
  const visible = active && !session.isDemo;
  const current = visible && items ? addUnreadIds(seen, items) : active ? seen : NONE;
  if (current !== seen) setSeen(current);
  useEffect(() => {
    if (!visible || !items) {
      if (!active) attempted.current = NONE;
      return;
    }
    const pending = unattemptedUnread(items, attempted.current);
    if (!pending.length) return;
    attempted.current = new Set([...attempted.current, ...pending.map((item) => item.id)]);
    void markAllRead();
  }, [visible, active, items, markAllRead]);
  return current;
}

export function useFollowRequests<T = FollowRequest[]>(select?: (requests: FollowRequest[]) => T) {
  const session = useClientSession();
  return useQuery<FollowRequest[], Error, T>({
    queryKey: keys.followRequests(session),
    enabled: signedIn(session),
    queryFn: () => fetchFollowRequests(account(session)),
    staleTime: 0,
    select,
  });
}

export function useAnswerFollowRequest() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const requestsKey = keys.followRequests(session);
  const settle = async (save: Promise<void>, message: string, undo?: () => void) => {
    try {
      await save;
      session.notify.show({ message, undo });
    } catch (error) {
      session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
    }
    void queryClient.invalidateQueries({ queryKey: keys.notifications(session) });
    void queryClient.invalidateQueries({ queryKey: keys.diary(session) });
  };
  return (person: FollowRequest, accept: boolean) => {
    patchQuery<FollowRequest[]>(queryClient, requestsKey, (current) => current.filter((item) => item.id !== person.id));
    const supabase = account(session);
    return accept
      ? settle(answerFollowRequest(supabase, person.id, true), followRequestLabels.accepted, () => void settle(removeFollower(supabase, person.id), followerRemovedLabel(person.name)))
      : settle(answerFollowRequest(supabase, person.id, false), followRequestLabels.refused);
  };
}

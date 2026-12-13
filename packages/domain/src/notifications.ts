import { meetingGameLabels } from './labels';
import { dayKey, formatClock, formatDayHeading, formatRelative } from './when';
export type NotificationKind =
  | 'meeting_proposed'
  | 'meeting_created'
  | 'meeting_scheduled'
  | 'meeting_changed'
  | 'meeting_cancelled'
  | 'meeting_rsvp_reminder'
  | 'meeting_reminder'
  | 'message_reply'
  | 'message_mention'
  | 'message_new'
  | 'cycle_started'
  | 'invite_accepted'
  | 'ranking_leader'
  | 'vote_threshold'
  | 'follow_request'
  | 'follow_accepted'
  | 'votes_revealed';

export const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  'meeting_proposed', 'meeting_created', 'meeting_scheduled', 'meeting_changed', 'meeting_cancelled',
  'meeting_rsvp_reminder', 'meeting_reminder', 'message_reply', 'message_mention', 'message_new',
  'cycle_started', 'invite_accepted', 'ranking_leader', 'vote_threshold',
  'follow_request', 'follow_accepted', 'votes_revealed',
];

export function isNotificationKind(value: unknown): value is NotificationKind {
  return typeof value === 'string' && (NOTIFICATION_KINDS as readonly string[]).includes(value);
}

export interface UserNotification {
  id: string;
  user_id: string;
  club_id: string | null;
  kind: NotificationKind;
  actor_id: string | null;
  payload: NotificationPayload;
  href: string;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPayload {
  club_name?: string;
  club_slug?: string;
  actor_name?: string | null;
  meeting_id?: string;
  title?: string | null;
  status?: string;
  starts_at?: string | null;
  mode?: string;
  location_name?: string | null;
  changed?: Array<'time' | 'place' | 'mode' | 'game'>;
  previous_starts_at?: string | null;
  previous_location_name?: string | null;
  reason?: string | null;
  previous_status?: string;
  reminder?: string;
  thread_kind?: 'cycle' | 'meeting';
  thread_id?: string;
  message_id?: string;
  parent_id?: string | null;
  preview?: string;
  cycle_id?: string;
  month?: string;
  game_id?: string | null;
  game_title?: string | null;
  invite_id?: string;
  [key: string]: unknown;
}

export type NotificationGroup = 'meetings' | 'conversation' | 'club' | 'people';

export function notificationGroup(kind: NotificationKind): NotificationGroup {
  if (kind.startsWith('meeting_')) return 'meetings';
  if (kind.startsWith('message_')) return 'conversation';
  if (kind.startsWith('follow_')) return 'people';
  return 'club';
}

export interface NotificationCard {
  title: string;
  subject: string | null;
  quote: string | null;
  startsAt: string | null;
  place: string | null;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

function meetingChangeTitle({ changed, status }: Pick<NotificationPayload, 'changed' | 'status'>): string {
  if (changed?.length === 1 && changed[0] === 'game') return status === 'scheduled' ? meetingGameLabels.confirmed : meetingGameLabels.gameSet;
  if (changed?.length === 1 && changed[0] === 'time') return 'Nova data';
  if (changed?.length === 1 && changed[0] === 'place') return 'Novo local';
  return 'Encontro alterado';
}

function notificationCardTitle({ kind, payload }: Pick<UserNotification, 'kind' | 'payload'>): string {
  const who = text(payload.actor_name)?.split(/\s+/)[0] ?? 'Alguém';
  switch (kind) {
    case 'meeting_proposed': return 'Encontro proposto';
    case 'meeting_created': return 'Novo encontro';
    case 'meeting_scheduled': return 'Encontro marcado';
    case 'meeting_changed': return meetingChangeTitle(payload);
    case 'meeting_cancelled': return 'Encontro cancelado';
    case 'meeting_rsvp_reminder': return 'Você vai?';
    case 'meeting_reminder': return 'Lembrete de encontro';
    case 'message_reply': return `${who} respondeu você`;
    case 'message_mention': return `${who} mencionou você`;
    case 'message_new': return `${who} enviou uma mensagem`;
    case 'cycle_started': return 'Novo jogo do ciclo';
    case 'invite_accepted': return `${who} entrou no clube`;
    case 'ranking_leader': return 'Novo líder no ranking';
    case 'vote_threshold': return 'Novos jogos na votação';
    case 'follow_request': return `${who} quer seguir você`;
    case 'follow_accepted': return `${who} aceitou seu pedido`;
    case 'votes_revealed': return 'Votos revelados';
    default: return 'Novidade no clube';
  }
}

export function notificationCard(notification: Pick<UserNotification, 'kind' | 'payload'>): NotificationCard {
  const { kind, payload } = notification;
  const card = { title: notificationCardTitle(notification), subject: null, quote: null, startsAt: null, place: null };
  if (kind === 'meeting_cancelled') return { ...card, subject: text(payload.title), quote: text(payload.reason) };
  if (kind.startsWith('meeting_'))
    return {
      ...card,
      subject: text(payload.title),
      startsAt: text(payload.starts_at),
      place: text(payload.location_name) ?? (payload.mode === 'online' ? 'Online' : null),
    };
  if (kind.startsWith('message_')) return { ...card, subject: text(payload.title), quote: text(payload.preview) };
  return { ...card, subject: text(payload.game_title) };
}

export function notificationMeetingId(notification: Pick<UserNotification, 'kind' | 'payload'>): string | null {
  const { kind, payload } = notification;
  if (kind.startsWith('meeting_')) return text(payload.meeting_id);
  if (kind.startsWith('message_') && payload.thread_kind === 'meeting') return text(payload.thread_id);
  return null;
}

export function withCurrentMeetingLabels<T extends Pick<UserNotification, 'kind' | 'payload'>>(
  notifications: readonly T[],
  labelOf: ReadonlyMap<string, string>,
): T[] {
  return notifications.map(notification => {
    const meetingId = notificationMeetingId(notification);
    const label = meetingId ? labelOf.get(meetingId) : undefined;
    return label && label !== notification.payload.title ? { ...notification, payload: { ...notification.payload, title: label } } : notification;
  });
}

export function notificationText(notification: Pick<UserNotification, 'kind' | 'payload'>): string {
  const { title, subject } = notificationCard(notification);
  if (!subject || notification.kind.startsWith('message_')) return title;
  return title.endsWith('?') ? `${title} ${subject}` : `${title}: ${subject}`;
}

export function unreadCount(notifications: ReadonlyArray<Pick<UserNotification, 'read_at'>>): number {
  return notifications.reduce((total, notification) => total + (notification.read_at ? 0 : 1), 0);
}

export interface NotificationDay<T> {
  key: string;
  heading: string;
  today: boolean;
  items: T[];
}

export function groupNotificationsByDay<T extends Pick<UserNotification, 'created_at'>>(notifications: readonly T[], now = new Date()): NotificationDay<T>[] {
  const groups: NotificationDay<T>[] = [];
  for (const notification of notifications) {
    const key = dayKey(notification.created_at);
    const group = groups[groups.length - 1];
    if (group?.key === key) group.items.push(notification);
    else {
      const heading = formatDayHeading(notification.created_at, now);
      groups.push({ key, heading, today: heading === 'Hoje', items: [notification] });
    }
  }
  return groups;
}

export function notificationHref(notification: Pick<UserNotification, 'href' | 'payload'>): string {
  const href = notification.href;
  if (typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')) return href;
  return notification.payload.club_slug ? `/c/${notification.payload.club_slug}` : '/inicio';
}

export function notificationDestination(notification: Pick<UserNotification, 'href' | 'payload' | 'kind'>): string {
  const href = notificationHref(notification);
  const meetingMessage = notification.kind.startsWith('message_') && notification.payload.thread_kind === 'meeting';
  return meetingMessage && !href.includes('?') ? `${href}?aba=conversa` : href;
}

export function notificationTime(createdAt: string, today: boolean, now = new Date()): string {
  return today ? formatRelative(createdAt, now) : formatClock(createdAt);
}

export type ThreadKind = 'cycle' | 'meeting';
export type ThreadNotificationLevel = 'all' | 'replies' | 'mentions' | 'muted';
export const DEFAULT_THREAD_NOTIFICATION_LEVEL: ThreadNotificationLevel = 'replies';

export const threadNotificationLevelLabels: Readonly<Record<ThreadNotificationLevel, string>> = {
  all: 'Todas as mensagens',
  replies: 'Respostas e menções',
  mentions: 'Só menções',
  muted: 'Silenciada',
};

export const THREAD_NOTIFICATION_LEVELS: ReadonlyArray<{ level: ThreadNotificationLevel; label: string }> = (
  ['all', 'replies', 'mentions', 'muted'] as const
).map(level => ({ level, label: threadNotificationLevelLabels[level] }));

export function isThreadNotificationLevel(value: unknown): value is ThreadNotificationLevel {
  return value === 'all' || value === 'replies' || value === 'mentions' || value === 'muted';
}

export type MessageRelation = 'mention' | 'reply' | 'other';

export function messageNotificationKind(
  level: ThreadNotificationLevel,
  relation: MessageRelation,
): Extract<NotificationKind, 'message_mention' | 'message_reply' | 'message_new'> | null {
  if (level === 'muted') return null;
  if (relation === 'mention') return 'message_mention';
  if (relation === 'reply') return level === 'mentions' ? null : 'message_reply';
  return level === 'all' ? 'message_new' : null;
}

export interface ThreadMessage {
  id: string;
  thread_kind: ThreadKind;
  thread_id: string;
  club_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  mentioned_user_ids: string[];
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  spoiler?: boolean;
  spoiler_hint?: string | null;
  game_id?: string | null;
  author: { id: string; name: string; avatar_url: string | null; avatar_crop?: { x: number; y: number; zoom: number } | null };
  parent: { id: string; user_id: string; name: string; preview: string; deleted: boolean; spoiler?: boolean } | null;
  reactions: Array<{ emoji: string; count: number; mine: boolean; user_ids: string[] }>;
}

export interface ThreadMessagesPage {
  items: ThreadMessage[];
  next_before: string | null;
  club_id: string | null;
  notification_level: ThreadNotificationLevel;
  notification_level_custom: boolean;
  club_default_level: ThreadNotificationLevel;
}

export function groupThreadMessages<T extends Pick<ThreadMessage, 'user_id' | 'created_at'>>(messages: readonly T[]): T[][] {
  const groups: T[][] = [];
  for (const message of messages) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (last && last.user_id === message.user_id
      && new Date(last.created_at).toDateString() === new Date(message.created_at).toDateString()) group.push(message);
    else groups.push([message]);
  }
  return groups;
}

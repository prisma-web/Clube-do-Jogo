// In-app notifications (table user_notifications) and the per-thread notification level
// (docs/phase2-backend-contract.md, "Notificações" and "Conversa").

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
  | 'vote_threshold';

export const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  'meeting_proposed', 'meeting_created', 'meeting_scheduled', 'meeting_changed', 'meeting_cancelled',
  'meeting_rsvp_reminder', 'meeting_reminder', 'message_reply', 'message_mention', 'message_new',
  'cycle_started', 'invite_accepted', 'ranking_leader', 'vote_threshold',
];

export function isNotificationKind(value: unknown): value is NotificationKind {
  return typeof value === 'string' && (NOTIFICATION_KINDS as readonly string[]).includes(value);
}

/** A row of user_notifications. `payload` depends on `kind`; every club kind carries club_name and club_slug. */
export interface UserNotification {
  id: string;
  user_id: string;
  club_id: string | null;
  kind: NotificationKind;
  actor_id: string | null;
  payload: NotificationPayload;
  /** In-app destination, always starting with "/". */
  href: string;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPayload {
  club_name?: string;
  club_slug?: string;
  actor_name?: string | null;
  /** Meeting kinds, and messages of a meeting thread. */
  meeting_id?: string;
  /** Meeting label, or the cycle game for cycle threads. */
  title?: string | null;
  status?: string;
  starts_at?: string | null;
  mode?: string;
  location_name?: string | null;
  /** meeting_changed: which parts changed. */
  changed?: Array<'time' | 'place' | 'mode'>;
  previous_starts_at?: string | null;
  previous_location_name?: string | null;
  /** meeting_cancelled */
  reason?: string | null;
  previous_status?: string;
  /** meeting_rsvp_reminder / meeting_reminder: rsvp_7d, rsvp_3d, rsvp_1d, maybe_2d, going_3h. */
  reminder?: string;
  /** Message kinds. */
  thread_kind?: 'cycle' | 'meeting';
  thread_id?: string;
  message_id?: string;
  parent_id?: string | null;
  preview?: string;
  /** cycle_started */
  cycle_id?: string;
  month?: string;
  game_id?: string | null;
  game_title?: string | null;
  /** invite_accepted */
  invite_id?: string;
  [key: string]: unknown;
}

export type NotificationGroup = 'meetings' | 'conversation' | 'club';

export function notificationGroup(kind: NotificationKind): NotificationGroup {
  if (kind.startsWith('meeting_')) return 'meetings';
  if (kind.startsWith('message_')) return 'conversation';
  return 'club';
}

/** One line for the Atividade list, built from the payload (the row itself carries no text). */
export function notificationText(notification: Pick<UserNotification, 'kind' | 'payload'>): string {
  const { payload } = notification;
  const who = payload.actor_name || 'Alguém';
  const meeting = payload.title || 'Encontro do clube';
  switch (notification.kind) {
    case 'meeting_proposed': return `${who} propôs um encontro: ${meeting}`;
    case 'meeting_created': return `Novo encontro em planejamento: ${meeting}`;
    case 'meeting_scheduled': return `Encontro marcado: ${meeting}`;
    case 'meeting_changed': return `Encontro alterado: ${meeting}`;
    case 'meeting_cancelled': return `Encontro cancelado: ${meeting}`;
    case 'meeting_rsvp_reminder': return `Você vai? ${meeting}`;
    case 'meeting_reminder': return `É daqui a pouco: ${meeting}`;
    case 'message_reply': return `${who} respondeu você`;
    case 'message_mention': return `${who} mencionou você`;
    case 'message_new': return `${who} enviou uma mensagem`;
    case 'cycle_started': return payload.game_title ? `Novo ciclo: ${payload.game_title}` : 'Um novo ciclo começou';
    case 'invite_accepted': return `${who} entrou no clube pelo seu convite`;
    case 'ranking_leader': return 'A liderança do ranking mudou';
    case 'vote_threshold': return 'Novos jogos entraram na votação';
    default: return 'Novidade no clube';
  }
}

export function unreadCount(notifications: ReadonlyArray<Pick<UserNotification, 'read_at'>>): number {
  return notifications.reduce((total, notification) => total + (notification.read_at ? 0 : 1), 0);
}

// ---------------------------------------------------------------- thread notification level

export type ThreadKind = 'cycle' | 'meeting';
export type ThreadNotificationLevel = 'all' | 'replies' | 'mentions' | 'muted';
export const DEFAULT_THREAD_NOTIFICATION_LEVEL: ThreadNotificationLevel = 'replies';

export const THREAD_NOTIFICATION_LEVELS: ReadonlyArray<{ level: ThreadNotificationLevel; label: string }> = [
  { level: 'all', label: 'Todas as mensagens' },
  { level: 'replies', label: 'Respostas e menções' },
  { level: 'mentions', label: 'Só menções' },
  { level: 'muted', label: 'Silenciada' },
];

export function isThreadNotificationLevel(value: unknown): value is ThreadNotificationLevel {
  return value === 'all' || value === 'replies' || value === 'mentions' || value === 'muted';
}

/** How a message relates to the person who might be notified. */
export type MessageRelation = 'mention' | 'reply' | 'other';

/**
 * Which notification (if any) a message produces for one person at a given level; the same
 * table as the notify_thread_message trigger. A mention wins over a reply.
 */
export function messageNotificationKind(
  level: ThreadNotificationLevel,
  relation: MessageRelation,
): Extract<NotificationKind, 'message_mention' | 'message_reply' | 'message_new'> | null {
  if (level === 'muted') return null;
  if (relation === 'mention') return 'message_mention';
  if (relation === 'reply') return level === 'mentions' ? null : 'message_reply';
  return level === 'all' ? 'message_new' : null;
}

/** One message as returned by thread_messages / post_thread_message / edit_thread_message. */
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
  /** Meeting threads only: a deleted message stays as an empty placeholder. */
  deleted_at: string | null;
  author: { id: string; name: string; avatar_url: string | null; avatar_crop?: { x: number; y: number; zoom: number } | null };
  parent: { id: string; user_id: string; name: string; preview: string; deleted: boolean } | null;
  reactions: Array<{ emoji: string; count: number; mine: boolean; user_ids: string[] }>;
}

/** `thread_messages` result. `items` are newest first. */
export interface ThreadMessagesPage {
  items: ThreadMessage[];
  /** Pass as `before` to load older messages; null when this page reached the start. */
  next_before: string | null;
  /** Null when the caller cannot read the thread. */
  club_id: string | null;
  notification_level: ThreadNotificationLevel;
  notification_level_custom: boolean;
  club_default_level: ThreadNotificationLevel;
}

/**
 * Chat grouping: a message joins the previous one's group when it has the same author, is not a
 * reply, and comes within `windowMs` (5 minutes by default). `messages` are oldest first.
 */
export function groupThreadMessages<T extends Pick<ThreadMessage, 'user_id' | 'created_at' | 'parent_id'>>(
  messages: readonly T[],
  windowMs = 5 * 60_000,
): T[][] {
  const groups: T[][] = [];
  for (const message of messages) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (last && last.user_id === message.user_id && !message.parent_id
      && Date.parse(message.created_at) - Date.parse(last.created_at) <= windowMs) group.push(message);
    else groups.push([message]);
  }
  return groups;
}

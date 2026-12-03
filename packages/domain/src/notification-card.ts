import { formatTime } from './dates';
import type { NotificationKind, UserNotification } from './notifications';

const TIME_ZONE = 'America/Fortaleza';
const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: TIME_ZONE });
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', timeZone: TIME_ZONE });
const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: TIME_ZONE });

export interface NotificationDate {
  day: string;
  month: string;
  weekday: string;
  time: string;
}

export type NotificationLead =
  | { kind: 'date'; date: NotificationDate; cancelled: boolean }
  | { kind: 'person'; userId: string | null; name: string }
  | { kind: 'game'; gameId: string | null }
  | { kind: 'icon'; icon: 'meeting' | 'voting' | 'club' };

export interface NotificationFact {
  kind: 'time' | 'place';
  text: string;
  previous: string | null;
}

export interface NotificationCard {
  lead: NotificationLead;
  title: string;
  subject: string | null;
  quote: string | null;
  facts: NotificationFact[];
  club: string | null;
}

const MEETING_TITLES: Partial<Record<NotificationKind, string>> = {
  meeting_proposed: 'Encontro proposto',
  meeting_created: 'Encontro em planejamento',
  meeting_scheduled: 'Encontro marcado',
  meeting_changed: 'Encontro alterado',
  meeting_cancelled: 'Encontro cancelado',
  meeting_rsvp_reminder: 'Você vai ao encontro?',
  meeting_reminder: 'Encontro chegando',
};

const MESSAGE_VERBS: Partial<Record<NotificationKind, string>> = {
  message_reply: 'respondeu você',
  message_mention: 'mencionou você',
  message_new: 'enviou uma mensagem',
};

export function notificationDate(value: unknown): NotificationDate | null {
  const date = typeof value === 'string' ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return {
    day: dayFormat.format(date),
    month: monthFormat.format(date).replace('.', ''),
    weekday: weekdayFormat.format(date).replace('-feira', ''),
    time: formatTime(date),
  };
}

const when = (date: NotificationDate | null) => (date ? `${date.weekday}, ${date.time}` : null);

function meetingFacts({ kind, payload }: Pick<UserNotification, 'kind' | 'payload'>): NotificationFact[] {
  const changed = kind === 'meeting_changed' && Array.isArray(payload.changed) ? payload.changed : [];
  const time = when(notificationDate(payload.starts_at));
  const place = payload.location_name || (payload.mode === 'online' ? 'Online' : null);
  const before = notificationDate(payload.previous_starts_at);
  const facts: NotificationFact[] = [];
  if (time) facts.push({ kind: 'time', text: time, previous: changed.includes('time') && before ? `${before.day} ${before.month}, ${before.time}` : null });
  if (place) facts.push({ kind: 'place', text: place, previous: changed.includes('place') ? payload.previous_location_name || null : null });
  return facts;
}

export function notificationCard(notification: Pick<UserNotification, 'kind' | 'payload' | 'actor_id'>): NotificationCard {
  const { kind, payload, actor_id } = notification;
  const name = payload.actor_name || 'Alguém';
  const person: NotificationLead = { kind: 'person', userId: actor_id, name };
  const card = { subject: null, quote: null, facts: [], club: payload.club_name || null };

  const meetingTitle = MEETING_TITLES[kind];
  if (meetingTitle) {
    const date = notificationDate(payload.starts_at);
    const cancelled = kind === 'meeting_cancelled';
    return {
      ...card,
      lead: date ? { kind: 'date', date, cancelled } : { kind: 'icon', icon: 'meeting' },
      title: meetingTitle,
      subject: payload.title || null,
      quote: cancelled ? payload.reason || null : null,
      facts: cancelled ? [] : meetingFacts(notification),
    };
  }
  const verb = MESSAGE_VERBS[kind];
  if (verb) return { ...card, lead: person, title: `${name} ${verb}`, quote: payload.preview || null };
  switch (kind) {
    case 'cycle_started':
      return { ...card, lead: { kind: 'game', gameId: payload.game_id || null }, title: 'Novo jogo do clube', subject: payload.game_title || null };
    case 'invite_accepted':
      return { ...card, lead: person, title: `${name} entrou no clube` };
    case 'ranking_leader':
      return { ...card, lead: { kind: 'icon', icon: 'voting' }, title: 'Nova liderança na votação', subject: payload.game_title || null };
    case 'vote_threshold':
      return { ...card, lead: { kind: 'icon', icon: 'voting' }, title: 'Novos jogos na votação' };
    default:
      return { ...card, lead: { kind: 'icon', icon: 'club' }, title: 'Novidade no clube' };
  }
}

export type MeetingStatus = 'proposed' | 'planning' | 'scheduled' | 'cancelled' | 'done';
export type MeetingMode = 'in_person' | 'online';
export type RsvpStatus = 'going' | 'maybe' | 'not_going';
export type MeetingOptionKind = 'time' | 'place';
export type ClubMemberRole = 'owner' | 'admin' | 'member';

export interface ClubMeeting {
  id: string;
  club_id: string;
  cycle_id: string | null;
  title: string | null;
  status: MeetingStatus;
  mode: MeetingMode;
  starts_at: string | null;
  location_name: string | null;
  location_url: string | null;
  notes: string | null;
  created_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  changed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  label?: string;
}

export interface MeetingOption {
  id: string;
  kind: MeetingOptionKind;
  starts_at: string | null;
  location_name: string | null;
  location_url: string | null;
  proposed_by: string | null;
  created_at: string;
  votes: number;
  voter_ids: string[];
  mine: boolean;
}

export interface MeetingRsvp {
  user_id: string;
  status: RsvpStatus;
  reason: string | null;
  updated_at: string;
}

export interface MeetingMember {
  id: string;
  role: ClubMemberRole;
  name: string;
  avatar_url: string | null;
  avatar_crop?: { x: number; y: number; zoom: number } | null;
}

export interface ClubMeetingDetail {
  meeting: ClubMeeting & { label: string };
  my_role: ClubMemberRole | null;
  options: MeetingOption[];
  rsvps: MeetingRsvp[];
  my_rsvp: Omit<MeetingRsvp, 'user_id'> | null;
  counts: { going: number; maybe: number; not_going: number; pending: number; members: number };
  members: MeetingMember[];
}

export interface ClubMeetingSummary extends ClubMeeting {
  label: string;
  counts: { going: number; maybe: number; not_going: number };
  my_rsvp: RsvpStatus | null;
  option_count: number;
  my_vote_count: number;
}

export const MEETING_STATUS_LABELS: Record<MeetingStatus, string> = {
  proposed: 'Proposta',
  planning: 'Planejando',
  scheduled: 'Marcado',
  cancelled: 'Cancelado',
  done: 'Realizado',
};

export const MEETING_CHANGED_LABEL = 'Alterado';

export const nextMeetingCardLabels = {
  title: 'Próximo encontro',
  all: 'Todos',
  loadFailed: 'Não foi possível carregar',
  none: 'Nenhum encontro marcado',
  noneAdmin: 'Crie um e deixe o clube votar nas datas.',
  noneMember: 'Proponha um: os admins aprovam e o clube vota.',
  create: 'Novo encontro',
  propose: 'Propor encontro',
  dateUnknown: 'Data a definir',
  online: 'Online',
  yourAnswer: 'Sua resposta',
  noAnswer: 'Você ainda não respondeu.',
  change: 'Alterar',
  answer: 'Responder',
} as const;

export function nextMeetingPrompt(meeting: Pick<ClubMeetingSummary, 'option_count' | 'my_vote_count'>): { message: string; action: string } {
  if (!meeting.option_count) return { message: 'Ainda sem sugestões de data.', action: 'Sugerir' };
  return { message: meeting.my_vote_count ? 'Você já marcou o que pode.' : 'Marque o que você pode.', action: 'Votar' };
}

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  going: 'Vou',
  maybe: 'Talvez',
  not_going: 'Não vou',
};

export const RSVP_REASON_MAX_LENGTH = 280;

export function rsvpReasonSuggested(status: RsvpStatus): boolean {
  return status !== 'going';
}

const TRANSITIONS: Record<MeetingStatus, readonly MeetingStatus[]> = {
  proposed: ['planning', 'scheduled', 'cancelled'],
  planning: ['scheduled', 'cancelled'],
  scheduled: ['done', 'cancelled'],
  cancelled: [],
  done: [],
};

export function meetingTransitions(from: MeetingStatus): readonly MeetingStatus[] {
  return TRANSITIONS[from];
}

export function canTransitionMeeting(from: MeetingStatus, to: MeetingStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isMeetingOpen(status: MeetingStatus): boolean {
  return status === 'proposed' || status === 'planning' || status === 'scheduled';
}

export type MeetingAction =
  | 'approve'
  | 'suggest'
  | 'vote'
  | 'decide'
  | 'edit'
  | 'reschedule'
  | 'cancel'
  | 'complete'
  | 'rsvp';

export interface MeetingActor {
  userId: string;
  role: ClubMemberRole | null;
}

export function meetingActions(
  meeting: Pick<ClubMeeting, 'status' | 'starts_at' | 'created_by'>,
  actor: MeetingActor,
  now: Date = new Date(),
): MeetingAction[] {
  if (!actor.role) return [];
  const manager = actor.role === 'owner' || actor.role === 'admin';
  const proposer = meeting.created_by === actor.userId;
  const actions: MeetingAction[] = [];
  switch (meeting.status) {
    case 'proposed':
      actions.push('suggest', 'vote');
      if (manager) actions.push('approve', 'decide', 'edit', 'cancel');
      else if (proposer) actions.push('edit', 'cancel');
      break;
    case 'planning':
      actions.push('suggest', 'vote');
      if (manager) actions.push('decide', 'edit', 'cancel');
      break;
    case 'scheduled':
      actions.push('rsvp');
      if (manager) {
        actions.push('edit', 'reschedule', 'cancel');
        if (meeting.starts_at && Date.parse(meeting.starts_at) <= now.getTime()) actions.push('complete');
      }
      break;
    default:
      break;
  }
  return actions;
}

export function canMeetingAction(
  action: MeetingAction,
  meeting: Pick<ClubMeeting, 'status' | 'starts_at' | 'created_by'>,
  actor: MeetingActor,
  now: Date = new Date(),
): boolean {
  return meetingActions(meeting, actor, now).includes(action);
}

export function meetingLabel(meeting: Pick<ClubMeeting, 'title'> & { label?: string }, cycleGameTitle?: string | null): string {
  const title = meeting.title?.trim();
  if (title) return title;
  if (meeting.label) return meeting.label;
  return cycleGameTitle ? `Encontro de ${cycleGameTitle}` : 'Encontro do clube';
}

export function isMeetingChanged(meeting: Pick<ClubMeeting, 'status' | 'changed_at'>): boolean {
  return meeting.status === 'scheduled' && Boolean(meeting.changed_at);
}

export type MeetingReminderKind = 'rsvp_7d' | 'rsvp_3d' | 'rsvp_1d' | 'maybe_2d' | 'going_3h';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export const MEETING_REMINDER_RULES: ReadonlyArray<{ kind: MeetingReminderKind; answer: RsvpStatus | null; leadMs: number }> = [
  { kind: 'rsvp_7d', answer: null, leadMs: 7 * DAY },
  { kind: 'rsvp_3d', answer: null, leadMs: 3 * DAY },
  { kind: 'rsvp_1d', answer: null, leadMs: DAY },
  { kind: 'maybe_2d', answer: 'maybe', leadMs: 2 * DAY },
  { kind: 'going_3h', answer: 'going', leadMs: 3 * HOUR },
];

export interface MeetingReminder {
  kind: MeetingReminderKind;
  dueAt: Date;
}

export function meetingReminderSchedule(
  meeting: Pick<ClubMeeting, 'status' | 'starts_at'>,
  answer: RsvpStatus | null,
  now: Date = new Date(),
): MeetingReminder[] {
  if (meeting.status !== 'scheduled' || !meeting.starts_at) return [];
  const start = Date.parse(meeting.starts_at);
  if (!Number.isFinite(start) || start <= now.getTime()) return [];
  return MEETING_REMINDER_RULES.filter(rule => rule.answer === answer)
    .map(rule => ({ kind: rule.kind, dueAt: new Date(start - rule.leadMs) }))
    .filter(reminder => reminder.dueAt.getTime() > now.getTime())
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

export function nextMeetingReminder(
  meeting: Pick<ClubMeeting, 'status' | 'starts_at'>,
  answer: RsvpStatus | null,
  now: Date = new Date(),
): MeetingReminder | null {
  return meetingReminderSchedule(meeting, answer, now)[0] ?? null;
}

export function sortMeetingOptions<T extends Pick<MeetingOption, 'kind' | 'starts_at' | 'votes' | 'created_at'>>(options: readonly T[]): T[] {
  return [...options].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'time' ? -1 : 1;
    if (a.kind === 'time') return Date.parse(a.starts_at || '') - Date.parse(b.starts_at || '') || b.votes - a.votes;
    return b.votes - a.votes || Date.parse(a.created_at) - Date.parse(b.created_at);
  });
}

export function leadingMeetingOption<T extends Pick<MeetingOption, 'kind' | 'starts_at' | 'votes' | 'created_at'>>(
  options: readonly T[],
  kind: MeetingOptionKind,
): T | null {
  const candidates = options.filter(option => option.kind === kind);
  if (!candidates.length) return null;
  return candidates.reduce((best, option) => {
    if (option.votes !== best.votes) return option.votes > best.votes ? option : best;
    const order = kind === 'time'
      ? Date.parse(option.starts_at || '') - Date.parse(best.starts_at || '')
      : Date.parse(option.created_at) - Date.parse(best.created_at);
    return order < 0 ? option : best;
  });
}

type RsvpCounts = Record<RsvpStatus, number>;

export function moveRsvpCount<T extends RsvpCounts>(counts: T, from: RsvpStatus | null, to: RsvpStatus | null): T {
  const next = { ...counts };
  if (from) next[from] = Math.max(0, next[from] - 1);
  if (to) next[to] = next[to] + 1;
  return next;
}

export function withSummaryRsvp(
  meetings: readonly ClubMeetingSummary[],
  meetingId: string,
  status: RsvpStatus | null,
): ClubMeetingSummary[] {
  return meetings.map(meeting =>
    meeting.id === meetingId
      ? { ...meeting, my_rsvp: status, counts: moveRsvpCount(meeting.counts, meeting.my_rsvp, status) }
      : meeting,
  );
}

type MeetingTiming = Pick<ClubMeetingSummary, 'status' | 'starts_at' | 'updated_at'>;

export function splitMeetings<T extends MeetingTiming>(meetings: readonly T[]) {
  const upcoming = meetings
    .filter((meeting) => meeting.status === 'scheduled')
    .sort((left, right) => Date.parse(left.starts_at || '') - Date.parse(right.starts_at || ''));
  const planning = meetings.filter((meeting) => meeting.status === 'planning' || meeting.status === 'proposed');
  const past = meetings
    .filter((meeting) => meeting.status === 'done' || meeting.status === 'cancelled')
    .sort(
      (left, right) => Date.parse(right.starts_at || right.updated_at) - Date.parse(left.starts_at || left.updated_at),
    );
  return { upcoming, planning, past };
}

export function nextMeeting<T extends MeetingTiming>(meetings: readonly T[], now = Date.now()): T | null {
  const { upcoming, planning } = splitMeetings(meetings);
  return (
    upcoming.find((meeting) => Date.parse(meeting.starts_at || '') > now - 6 * 3600_000) ||
    planning.find((meeting) => meeting.status === 'planning') ||
    planning[0] ||
    null
  );
}

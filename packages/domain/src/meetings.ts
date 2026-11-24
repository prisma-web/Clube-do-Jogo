// Club meetings: states, who may do what, and the reminder schedule
// (docs/phase2-backend-contract.md, "Encontros"). The database enforces all of it; these helpers
// let a screen show only the actions that will be accepted.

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
  /** Title, or "Encontro de <jogo do ciclo>". Present in every RPC result. */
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

/** `club_meeting_detail` result. */
export interface ClubMeetingDetail {
  meeting: ClubMeeting & { label: string };
  my_role: ClubMemberRole | null;
  options: MeetingOption[];
  rsvps: MeetingRsvp[];
  my_rsvp: Omit<MeetingRsvp, 'user_id'> | null;
  counts: { going: number; maybe: number; not_going: number; pending: number; members: number };
  members: MeetingMember[];
}

/** One item of `club_meetings_overview`. */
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

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  going: 'Vou',
  maybe: 'Talvez',
  not_going: 'Não vou',
};

export const RSVP_REASON_MAX_LENGTH = 280;

/** The justification is optional for "Vou" and suggested for the other two. */
export function rsvpReasonSuggested(status: RsvpStatus): boolean {
  return status !== 'going';
}

// ---------------------------------------------------------------- state machine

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
  | 'approve' // approve_club_meeting
  | 'suggest' // add_meeting_option
  | 'vote' // set_meeting_option_vote
  | 'decide' // decide_club_meeting
  | 'edit' // update_club_meeting (title, mode, notes)
  | 'reschedule' // update_club_meeting (starts_at, location_*)
  | 'cancel' // cancel_club_meeting
  | 'complete' // complete_club_meeting
  | 'rsvp'; // set_meeting_rsvp

export interface MeetingActor {
  userId: string;
  /** Null when the person is not an active member of the club. */
  role: ClubMemberRole | null;
}

/** The actions the database accepts from this person on this meeting, right now. */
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

/** "Encontro de <jogo>" when the meeting has no title (mirrors meeting_label in the database). */
export function meetingLabel(meeting: Pick<ClubMeeting, 'title'> & { label?: string }, cycleGameTitle?: string | null): string {
  const title = meeting.title?.trim();
  if (title) return title;
  if (meeting.label) return meeting.label;
  return cycleGameTitle ? `Encontro de ${cycleGameTitle}` : 'Encontro do clube';
}

/** A scheduled meeting whose date or place changed after the decision shows "alterado". */
export function isMeetingChanged(meeting: Pick<ClubMeeting, 'status' | 'changed_at'>): boolean {
  return meeting.status === 'scheduled' && Boolean(meeting.changed_at);
}

// ---------------------------------------------------------------- reminders

export type MeetingReminderKind = 'rsvp_7d' | 'rsvp_3d' | 'rsvp_1d' | 'maybe_2d' | 'going_3h';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** Who is reminded when: `answer` null = has not answered. "Não vou" gets no reminder. */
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

/**
 * The reminders still ahead for one person, given their answer (same rule as
 * refresh_meeting_reminders): only for scheduled meetings in the future, and only moments that
 * have not passed yet.
 */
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

/** The next reminder this person will get, or null. */
export function nextMeetingReminder(
  meeting: Pick<ClubMeeting, 'status' | 'starts_at'>,
  answer: RsvpStatus | null,
  now: Date = new Date(),
): MeetingReminder | null {
  return meetingReminderSchedule(meeting, answer, now)[0] ?? null;
}

/** Suggestions ordered for a poll: dates first (soonest first), then places; most "posso" first within a tie. */
export function sortMeetingOptions<T extends Pick<MeetingOption, 'kind' | 'starts_at' | 'votes' | 'created_at'>>(options: readonly T[]): T[] {
  return [...options].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'time' ? -1 : 1;
    if (a.kind === 'time') return Date.parse(a.starts_at || '') - Date.parse(b.starts_at || '') || b.votes - a.votes;
    return b.votes - a.votes || Date.parse(a.created_at) - Date.parse(b.created_at);
  });
}

/** The most voted suggestion of a kind (earliest wins a tie), to preselect in the decision sheet. */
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

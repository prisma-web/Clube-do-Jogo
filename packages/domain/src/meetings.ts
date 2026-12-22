import { monthKey } from './dates';
import { meetingGameLabels } from './labels';

export type MeetingStatus = 'proposed' | 'planning' | 'scheduled' | 'cancelled' | 'done';
export type MeetingMode = 'in_person' | 'online';
export type RsvpStatus = 'going' | 'maybe' | 'not_going';
export type MeetingOptionKind = 'time' | 'place';
export type ClubMemberRole = 'owner' | 'admin' | 'member';
export type MeetingGame = 'current' | 'next' | 'none';

export const MEETING_GAMES: readonly MeetingGame[] = ['current', 'next', 'none'];

export interface ClubMeeting {
  id: string;
  club_id: string;
  cycle_id: string | null;
  awaiting_next_cycle?: boolean;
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

export const MEETING_DATE_UNKNOWN_LABEL = 'Data a definir';

export const nextMeetingCardLabels = {
  title: 'Próximo encontro',
  all: 'Todos',
  loadFailed: 'Não foi possível carregar',
  none: 'Nenhum encontro marcado',
  noneAdmin: 'Crie um e deixe o clube votar nas datas.',
  noneMember: 'Proponha um: os admins aprovam e o clube vota.',
  create: 'Novo encontro',
  propose: 'Propor encontro',
} as const;

export const MEETING_TABS = [
  { value: 'detalhes', label: 'Encontro' },
  { value: 'conversa', label: 'Conversa' },
] as const;

export type MeetingTab = (typeof MEETING_TABS)[number]['value'];

export const MEETING_TAB_VALUES: readonly MeetingTab[] = MEETING_TABS.map(tab => tab.value);

export function meetingTabOf(value: string | null | undefined): MeetingTab {
  return value === 'conversa' ? 'conversa' : 'detalhes';
}

export const meetingConversationLabels = {
  sections: 'Seções do encontro',
  empty: 'Combine os detalhes do encontro por aqui.',
  placeholder: 'Mensagem sobre o encontro',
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

export function meetingLabel(
  meeting: Pick<ClubMeeting, 'title'> & Partial<Pick<ClubMeeting, 'awaiting_next_cycle'>> & { label?: string },
  cycleGameTitle?: string | null,
): string {
  const title = meeting.title?.trim();
  if (title) return title;
  if (meeting.label) return meeting.label;
  if (cycleGameTitle) return meetingGameLabels.meetingOf(cycleGameTitle);
  return meeting.awaiting_next_cycle ? meetingGameLabels.nextMeeting : meetingGameLabels.clubMeeting;
}

export function defaultMeetingGame(startsAt: string | null, currentCycleMonth: string | null): MeetingGame {
  if (!currentCycleMonth) return 'next';
  if (!startsAt) return 'current';
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return 'current';
  return monthKey(start) > currentCycleMonth ? 'next' : 'current';
}

export function meetingGameOf(meeting: Pick<ClubMeeting, 'cycle_id' | 'awaiting_next_cycle'>, currentCycleId: string | null): MeetingGame | null {
  if (meeting.awaiting_next_cycle) return 'next';
  if (!meeting.cycle_id) return 'none';
  return meeting.cycle_id === currentCycleId ? 'current' : null;
}

export function meetingGameChoices(hasCurrentCycle: boolean): readonly MeetingGame[] {
  return hasCurrentCycle ? MEETING_GAMES : MEETING_GAMES.filter(game => game !== 'current');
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

export const MEETING_MODE_LABELS: Record<MeetingMode, string> = {
  in_person: 'Presencial',
  online: 'Online',
};

export const MEETING_MODES: readonly MeetingMode[] = ['in_person', 'online'];

export const RSVP_ORDER: readonly RsvpStatus[] = ['not_going', 'maybe', 'going'];

export function splitMeetings<T extends Pick<ClubMeeting, 'status' | 'starts_at' | 'updated_at'>>(meetings: readonly T[]): { upcoming: T[]; planning: T[]; past: T[] } {
  const upcoming = meetings
    .filter(meeting => meeting.status === 'scheduled')
    .sort((left, right) => Date.parse(left.starts_at || '') - Date.parse(right.starts_at || ''));
  const planning = meetings.filter(meeting => meeting.status === 'planning' || meeting.status === 'proposed');
  const past = meetings
    .filter(meeting => meeting.status === 'done' || meeting.status === 'cancelled')
    .sort((left, right) => Date.parse(right.starts_at || right.updated_at) - Date.parse(left.starts_at || left.updated_at));
  return { upcoming, planning, past };
}

export function meetingsAhead<T extends Pick<ClubMeeting, 'status' | 'starts_at' | 'updated_at'>>(meetings: readonly T[], now: number = Date.now()): T[] {
  const { upcoming, planning } = splitMeetings(meetings);
  return [
    ...upcoming.filter(meeting => Date.parse(meeting.starts_at || '') > now - 6 * HOUR),
    ...planning.filter(meeting => meeting.status === 'planning'),
    ...planning.filter(meeting => meeting.status === 'proposed'),
  ];
}

export function nextMeeting<T extends Pick<ClubMeeting, 'status' | 'starts_at' | 'updated_at'>>(meetings: readonly T[], now: number = Date.now()): T | null {
  return meetingsAhead(meetings, now)[0] ?? null;
}

export type MeetingPlanningCue = { kind: 'proposed' } | { kind: 'suggest' } | { kind: 'vote' } | { kind: 'options'; count: number };

export function meetingPlanningCue(meeting: Pick<ClubMeetingSummary, 'status' | 'option_count' | 'my_vote_count'>): MeetingPlanningCue {
  if (meeting.status === 'proposed') return { kind: 'proposed' };
  if (!meeting.option_count) return { kind: 'suggest' };
  if (!meeting.my_vote_count) return { kind: 'vote' };
  return { kind: 'options', count: meeting.option_count };
}

export function meetingSuggestionCount(count: number): string {
  return `${count} ${count === 1 ? 'sugestão' : 'sugestões'}`;
}

export function meetingOptionVotesLabel(votes: number): string {
  if (votes === 0) return 'Ninguém marcou ainda';
  return votes === 1 ? '1 pode' : `${votes} podem`;
}

export function meetingDecisionVotesLabel(votes: number): string {
  return votes === 1 ? '1 pessoa pode' : `${votes} pessoas podem`;
}

export function meetingCreatedMessage(status: MeetingStatus): string {
  if (status === 'proposed') return 'Proposta enviada aos administradores';
  return status === 'scheduled' ? 'Encontro marcado' : 'Encontro criado';
}

export function rsvpAnsweredMessage(status: RsvpStatus | null): string {
  return status ? `Resposta registrada: ${RSVP_LABELS[status]}` : 'Resposta removida';
}

export function rsvpReasonPrompt(status: RsvpStatus): { title: string; placeholder: string } {
  if (status === 'going') return { title: 'Algum recado?', placeholder: 'Levo o tabuleiro' };
  if (status === 'maybe') return { title: 'O que falta para confirmar?', placeholder: 'Depende do trabalho' };
  return { title: 'Quer dizer o motivo?', placeholder: 'Estarei viajando' };
}

export function meetingPlaceLabels(mode: MeetingMode): { name: string; namePlaceholder: string; url: string; section: string; suggest: string } {
  return mode === 'online'
    ? { name: 'Onde (opcional)', namePlaceholder: 'Discord do clube', url: 'Link da chamada (opcional)', section: 'Onde', suggest: 'Sugerir onde' }
    : { name: 'Lugar (opcional)', namePlaceholder: 'Café, casa de alguém…', url: 'Link do mapa (opcional)', section: 'Lugares', suggest: 'Sugerir lugar' };
}

export interface MeetingFormValues {
  title: string;
  mode: MeetingMode;
  notes: string;
  startsAt: string | null;
  placeName: string;
  placeUrl: string;
  game: MeetingGame | null;
}

export type MeetingChanges = Partial<{
  game: MeetingGame;
  title: string | null;
  mode: MeetingMode;
  notes: string | null;
  starts_at: string | null;
  location_name: string | null;
  location_url: string | null;
}>;

export function meetingEditChanges(
  meeting: Pick<ClubMeeting, 'title' | 'mode' | 'notes' | 'starts_at' | 'location_name' | 'location_url'>,
  values: MeetingFormValues,
  reschedule: boolean,
  initialGame: MeetingGame | null = null,
): MeetingChanges {
  const changes: MeetingChanges = {};
  if (values.game && values.game !== initialGame) changes.game = values.game;
  if (values.title.trim() !== (meeting.title || '')) changes.title = values.title.trim() || null;
  if (values.mode !== meeting.mode) changes.mode = values.mode;
  if (values.notes.trim() !== (meeting.notes || '')) changes.notes = values.notes.trim() || null;
  if (reschedule) {
    if (values.startsAt && values.startsAt !== (meeting.starts_at ? new Date(meeting.starts_at).toISOString() : null)) changes.starts_at = values.startsAt;
    if (values.placeName.trim() !== (meeting.location_name || '')) changes.location_name = values.placeName.trim() || null;
    if (values.placeUrl.trim() !== (meeting.location_url || '')) changes.location_url = values.placeUrl.trim() || null;
  }
  return changes;
}

export interface MeetingDecision {
  timeOption: string | null;
  placeOption: string | null;
  startsAt: string | null;
  placeName: string;
  placeUrl: string;
}

export const DECIDE_OTHER = 'other';
export const DECIDE_LATER = 'later';

export type DecisionCheck = { ok: true; decision: MeetingDecision } | { ok: false; error: string };

export function meetingDecision(
  options: readonly Pick<MeetingOption, 'id' | 'kind'>[],
  choice: { time: string; place: string; startsAt: string | null; placeName: string; placeUrl: string },
): DecisionCheck {
  const time = choice.time === DECIDE_OTHER || options.some(option => option.kind === 'time' && option.id === choice.time) ? choice.time : DECIDE_OTHER;
  const place = choice.place === DECIDE_OTHER || choice.place === DECIDE_LATER || options.some(option => option.kind === 'place' && option.id === choice.place) ? choice.place : DECIDE_LATER;
  if (time === DECIDE_OTHER && !choice.startsAt) return { ok: false, error: 'Escolha uma das datas sugeridas ou informe a data e a hora.' };
  if (place === DECIDE_OTHER && !choice.placeName.trim()) return { ok: false, error: 'Diga o nome do lugar, ou escolha “Definir depois”.' };
  return {
    ok: true,
    decision: {
      timeOption: time === DECIDE_OTHER ? null : time,
      placeOption: place === DECIDE_OTHER || place === DECIDE_LATER ? null : place,
      startsAt: time === DECIDE_OTHER ? choice.startsAt : null,
      placeName: place === DECIDE_OTHER ? choice.placeName : '',
      placeUrl: place === DECIDE_OTHER ? choice.placeUrl : '',
    },
  };
}

export function withDetailRsvp(
  detail: ClubMeetingDetail,
  userId: string,
  status: RsvpStatus | null,
  reason: string | null,
  now: Date = new Date(),
): ClubMeetingDetail {
  const previous = detail.my_rsvp?.status ?? null;
  const updatedAt = now.toISOString();
  const others = detail.rsvps.filter(rsvp => rsvp.user_id !== userId);
  const counts = moveRsvpCount(detail.counts, previous, status);
  counts.pending = Math.max(0, detail.counts.pending + (previous ? 1 : 0) - (status ? 1 : 0));
  return {
    ...detail,
    my_rsvp: status ? { status, reason, updated_at: updatedAt } : null,
    rsvps: status ? [...others, { user_id: userId, status, reason, updated_at: updatedAt }] : others,
    counts,
  };
}

export function withOptionVote(detail: ClubMeetingDetail, optionId: string, userId: string, available: boolean): ClubMeetingDetail {
  return {
    ...detail,
    options: detail.options.map(option => {
      if (option.id !== optionId || option.mine === available) return option;
      const voters = option.voter_ids.filter(id => id !== userId);
      const voter_ids = available ? [...voters, userId] : voters;
      return { ...option, mine: available, voter_ids, votes: voter_ids.length };
    }),
  };
}

export function isLeadingOption(option: Pick<MeetingOption, 'id' | 'votes'>, leaderId: string | undefined, optionCount: number): boolean {
  return option.id === leaderId && option.votes > 0 && optionCount > 1;
}

export function canRemoveMeetingOption(option: Pick<MeetingOption, 'proposed_by'>, actor: MeetingActor): boolean {
  return actor.role === 'owner' || actor.role === 'admin' || option.proposed_by === actor.userId;
}

const ATTENDANCE_ORDER: ReadonlyArray<RsvpStatus | 'pending'> = ['going', 'maybe', 'not_going', 'pending'];

export function attendanceRows(detail: Pick<ClubMeetingDetail, 'meeting' | 'rsvps' | 'members'>): Array<{ member: MeetingMember; rsvp: MeetingRsvp | undefined }> {
  const answers = new Map(detail.rsvps.map(rsvp => [rsvp.user_id, rsvp]));
  const closed = detail.meeting.status !== 'scheduled';
  return detail.members
    .map(member => ({ member, rsvp: answers.get(member.id) }))
    .filter(row => !closed || row.rsvp)
    .sort(
      (left, right) =>
        ATTENDANCE_ORDER.indexOf(left.rsvp?.status ?? 'pending') - ATTENDANCE_ORDER.indexOf(right.rsvp?.status ?? 'pending') ||
        left.member.name.localeCompare(right.member.name, 'pt-BR'),
    );
}

export function showsAttendance(detail: Pick<ClubMeetingDetail, 'meeting' | 'rsvps'>): boolean {
  return detail.meeting.status === 'scheduled' || detail.meeting.status === 'done' || detail.rsvps.length > 0;
}

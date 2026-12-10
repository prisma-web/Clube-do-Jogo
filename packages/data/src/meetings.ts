import type {
  ClubMeeting,
  ClubMeetingDetail,
  ClubMeetingSummary,
  MeetingChanges,
  MeetingDecision,
  MeetingFormValues,
  MeetingOption,
  MeetingRsvp,
  RsvpStatus,
} from '@clube-do-jogo/domain';
import { callRpc } from './club-rpc';
import type { DataSupabaseClient } from './supabase';

export type LabelledMeeting = ClubMeeting & { label: string };

const blank = (value: string) => value.trim() || null;

export function fetchMeetings(supabase: DataSupabaseClient, clubId: string): Promise<ClubMeetingSummary[]> {
  return callRpc<ClubMeetingSummary[] | null>(
    supabase,
    'club_meetings_overview',
    { target_club: clubId, include_history: true },
    'Não foi possível carregar os encontros.',
  ).then(items => items || []);
}

export function fetchMeeting(supabase: DataSupabaseClient, meetingId: string): Promise<ClubMeetingDetail | null> {
  return callRpc<ClubMeetingDetail | null>(supabase, 'club_meeting_detail', { target_meeting: meetingId }, 'Não foi possível carregar o encontro.');
}

export function createMeeting(supabase: DataSupabaseClient, clubId: string, values: MeetingFormValues): Promise<LabelledMeeting> {
  return callRpc<LabelledMeeting>(
    supabase,
    'create_club_meeting',
    {
      target_club: clubId,
      meeting_title: blank(values.title),
      meeting_mode: values.mode,
      meeting_notes: blank(values.notes),
      meeting_starts_at: values.startsAt,
      place_name: blank(values.placeName),
      place_url: blank(values.placeUrl),
    },
    'Não foi possível criar o encontro. Tente novamente.',
  );
}

export function approveMeeting(supabase: DataSupabaseClient, meetingId: string): Promise<LabelledMeeting> {
  return callRpc<LabelledMeeting>(supabase, 'approve_club_meeting', { target_meeting: meetingId }, 'Não foi possível aprovar a proposta. Tente novamente.');
}

export type MeetingOptionInput = { kind: 'time'; startsAt: string } | { kind: 'place'; name: string; url: string };

export function addMeetingOption(supabase: DataSupabaseClient, meetingId: string, option: MeetingOptionInput): Promise<MeetingOption> {
  return callRpc<MeetingOption>(
    supabase,
    'add_meeting_option',
    option.kind === 'time'
      ? { target_meeting: meetingId, option_kind: 'time', option_starts_at: option.startsAt }
      : { target_meeting: meetingId, option_kind: 'place', place_name: blank(option.name), place_url: blank(option.url) },
    'Não foi possível adicionar a sugestão. Tente novamente.',
  );
}

export function removeMeetingOption(supabase: DataSupabaseClient, optionId: string): Promise<null> {
  return callRpc<null>(supabase, 'remove_meeting_option', { target_option: optionId }, 'Não foi possível remover a sugestão. Tente novamente.');
}

export function setOptionVote(supabase: DataSupabaseClient, optionId: string, available: boolean): Promise<boolean> {
  return callRpc<boolean>(
    supabase,
    'set_meeting_option_vote',
    { target_option: optionId, available },
    'Não foi possível registrar sua disponibilidade. Tente novamente.',
  );
}

export function decideMeeting(supabase: DataSupabaseClient, meetingId: string, decision: MeetingDecision): Promise<LabelledMeeting> {
  return callRpc<LabelledMeeting>(
    supabase,
    'decide_club_meeting',
    {
      target_meeting: meetingId,
      time_option: decision.timeOption,
      place_option: decision.placeOption,
      meeting_starts_at: decision.timeOption ? null : decision.startsAt,
      place_name: decision.placeOption ? null : blank(decision.placeName),
      place_url: decision.placeOption ? null : blank(decision.placeUrl),
    },
    'Não foi possível marcar o encontro. Tente novamente.',
  );
}

export function updateMeeting(supabase: DataSupabaseClient, meetingId: string, changes: MeetingChanges): Promise<LabelledMeeting> {
  return callRpc<LabelledMeeting>(supabase, 'update_club_meeting', { target_meeting: meetingId, changes }, 'Não foi possível salvar o encontro. Tente novamente.');
}

export function cancelMeeting(supabase: DataSupabaseClient, meetingId: string, reason: string): Promise<LabelledMeeting> {
  return callRpc<LabelledMeeting>(
    supabase,
    'cancel_club_meeting',
    { target_meeting: meetingId, reason: blank(reason) },
    'Não foi possível cancelar o encontro. Tente novamente.',
  );
}

export function completeMeeting(supabase: DataSupabaseClient, meetingId: string): Promise<LabelledMeeting> {
  return callRpc<LabelledMeeting>(supabase, 'complete_club_meeting', { target_meeting: meetingId }, 'Não foi possível concluir o encontro. Tente novamente.');
}

export function setRsvp(supabase: DataSupabaseClient, meetingId: string, status: RsvpStatus | null, reason: string | null = null): Promise<MeetingRsvp | null> {
  return callRpc<MeetingRsvp | null>(
    supabase,
    'set_meeting_rsvp',
    { target_meeting: meetingId, rsvp_status: status, rsvp_reason: reason?.trim() || null },
    'Não foi possível registrar sua resposta. Tente novamente.',
  );
}

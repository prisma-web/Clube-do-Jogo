import type { DataSupabaseClient } from "@clube-do-jogo/data";
import type {
  ClubMeeting,
  ClubMeetingDetail,
  ClubMeetingSummary,
  MeetingMode,
  MeetingOption,
  MeetingOptionKind,
  MeetingRsvp,
  MeetingStatus,
  RsvpStatus,
} from "@clube-do-jogo/domain/meetings";
import { callRpc } from "./club-rpc";

export type {
  ClubMeeting,
  ClubMeetingDetail,
  ClubMeetingSummary,
  MeetingMode,
  MeetingOption,
  MeetingOptionKind,
  MeetingRsvp,
  MeetingStatus,
  RsvpStatus,
};

type LabelledMeeting = ClubMeeting & { label: string };

/** Cache keys (per club, through `useStaleQuery`). The overview always includes the history. */
export const MEETINGS_KEY = "meetings";
export const meetingKey = (id: string) => `meeting:${id}`;

export const MEETING_MODE_LABELS: Record<MeetingMode, string> = {
  in_person: "Presencial",
  online: "Online",
};

export function fetchMeetings(supabase: DataSupabaseClient, clubId: string) {
  return callRpc<ClubMeetingSummary[] | null>(
    supabase,
    "club_meetings_overview",
    { target_club: clubId, include_history: true },
    "Não foi possível carregar os encontros.",
  ).then((items) => items || []);
}

/** Null when the meeting does not exist or the person cannot read it. */
export function fetchMeeting(supabase: DataSupabaseClient, meetingId: string) {
  return callRpc<ClubMeetingDetail | null>(
    supabase,
    "club_meeting_detail",
    { target_meeting: meetingId },
    "Não foi possível carregar o encontro.",
  );
}

/** The meetings of the overview, split the way the list shows them. */
export function splitMeetings(meetings: readonly ClubMeetingSummary[]) {
  const upcoming = meetings
    .filter((meeting) => meeting.status === "scheduled")
    .sort((left, right) => Date.parse(left.starts_at || "") - Date.parse(right.starts_at || ""));
  const planning = meetings.filter((meeting) => meeting.status === "planning" || meeting.status === "proposed");
  const past = meetings
    .filter((meeting) => meeting.status === "done" || meeting.status === "cancelled")
    .sort(
      (left, right) => Date.parse(right.starts_at || right.updated_at) - Date.parse(left.starts_at || left.updated_at),
    );
  return { upcoming, planning, past };
}

/** The meeting the hub highlights: the next scheduled one that has not ended, else one being planned. */
export function nextMeeting(meetings: readonly ClubMeetingSummary[], now = Date.now()) {
  const { upcoming, planning } = splitMeetings(meetings);
  // A meeting that started up to 6 hours ago still counts as "now" for the people on their way.
  return (
    upcoming.find((meeting) => Date.parse(meeting.starts_at || "") > now - 6 * 3600_000) ||
    planning.find((meeting) => meeting.status === "planning") ||
    planning[0] ||
    null
  );
}

export interface MeetingFormValues {
  title: string;
  mode: MeetingMode;
  notes: string;
  startsAt: string | null;
  placeName: string;
  placeUrl: string;
}

const blank = (value: string) => value.trim() || null;

export function createMeeting(supabase: DataSupabaseClient, clubId: string, values: MeetingFormValues) {
  return callRpc<LabelledMeeting>(
    supabase,
    "create_club_meeting",
    {
      target_club: clubId,
      meeting_title: blank(values.title),
      meeting_mode: values.mode,
      meeting_notes: blank(values.notes),
      meeting_starts_at: values.startsAt,
      place_name: blank(values.placeName),
      place_url: blank(values.placeUrl),
    },
    "Não foi possível criar o encontro. Tente novamente.",
  );
}

export function approveMeeting(supabase: DataSupabaseClient, meetingId: string) {
  return callRpc<LabelledMeeting>(
    supabase,
    "approve_club_meeting",
    { target_meeting: meetingId },
    "Não foi possível aprovar a proposta. Tente novamente.",
  );
}

export function addMeetingOption(
  supabase: DataSupabaseClient,
  meetingId: string,
  option: { kind: "time"; startsAt: string } | { kind: "place"; name: string; url: string },
) {
  return callRpc<MeetingOption>(
    supabase,
    "add_meeting_option",
    option.kind === "time"
      ? { target_meeting: meetingId, option_kind: "time", option_starts_at: option.startsAt }
      : {
          target_meeting: meetingId,
          option_kind: "place",
          place_name: blank(option.name),
          place_url: blank(option.url),
        },
    "Não foi possível adicionar a sugestão. Tente novamente.",
  );
}

export function removeMeetingOption(supabase: DataSupabaseClient, optionId: string) {
  return callRpc<null>(
    supabase,
    "remove_meeting_option",
    { target_option: optionId },
    "Não foi possível remover a sugestão. Tente novamente.",
  );
}

export function setOptionVote(supabase: DataSupabaseClient, optionId: string, available: boolean) {
  return callRpc<boolean>(
    supabase,
    "set_meeting_option_vote",
    { target_option: optionId, available },
    "Não foi possível registrar sua disponibilidade. Tente novamente.",
  );
}

export interface MeetingDecision {
  timeOption: string | null;
  placeOption: string | null;
  startsAt: string | null;
  placeName: string;
  placeUrl: string;
}

export function decideMeeting(supabase: DataSupabaseClient, meetingId: string, decision: MeetingDecision) {
  return callRpc<LabelledMeeting>(
    supabase,
    "decide_club_meeting",
    {
      target_meeting: meetingId,
      time_option: decision.timeOption,
      place_option: decision.placeOption,
      meeting_starts_at: decision.timeOption ? null : decision.startsAt,
      place_name: decision.placeOption ? null : blank(decision.placeName),
      place_url: decision.placeOption ? null : blank(decision.placeUrl),
    },
    "Não foi possível marcar o encontro. Tente novamente.",
  );
}

export type MeetingChanges = Partial<{
  title: string | null;
  mode: MeetingMode;
  notes: string | null;
  starts_at: string | null;
  location_name: string | null;
  location_url: string | null;
}>;

export function updateMeeting(supabase: DataSupabaseClient, meetingId: string, changes: MeetingChanges) {
  return callRpc<LabelledMeeting>(
    supabase,
    "update_club_meeting",
    { target_meeting: meetingId, changes },
    "Não foi possível salvar o encontro. Tente novamente.",
  );
}

export function cancelMeeting(supabase: DataSupabaseClient, meetingId: string, reason: string) {
  return callRpc<LabelledMeeting>(
    supabase,
    "cancel_club_meeting",
    { target_meeting: meetingId, reason: blank(reason) },
    "Não foi possível cancelar o encontro. Tente novamente.",
  );
}

export function completeMeeting(supabase: DataSupabaseClient, meetingId: string) {
  return callRpc<LabelledMeeting>(
    supabase,
    "complete_club_meeting",
    { target_meeting: meetingId },
    "Não foi possível concluir o encontro. Tente novamente.",
  );
}

export function setRsvp(
  supabase: DataSupabaseClient,
  meetingId: string,
  status: RsvpStatus | null,
  reason: string | null = null,
) {
  return callRpc<MeetingRsvp | null>(
    supabase,
    "set_meeting_rsvp",
    { target_meeting: meetingId, rsvp_status: status, rsvp_reason: reason?.trim() || null },
    "Não foi possível registrar sua resposta. Tente novamente.",
  );
}

// ───── Optimistic edits of the cached payloads ─────

type Counts = { going: number; maybe: number; not_going: number };

function moveCount<T extends Counts>(counts: T, from: RsvpStatus | null, to: RsvpStatus | null): T {
  const next = { ...counts };
  if (from) next[from] = Math.max(0, next[from] - 1);
  if (to) next[to] = next[to] + 1;
  return next;
}

/** The overview with this person's answer to one meeting changed. */
export function withSummaryRsvp(
  meetings: readonly ClubMeetingSummary[],
  meetingId: string,
  status: RsvpStatus | null,
): ClubMeetingSummary[] {
  return meetings.map((meeting) =>
    meeting.id === meetingId
      ? { ...meeting, my_rsvp: status, counts: moveCount(meeting.counts, meeting.my_rsvp, status) }
      : meeting,
  );
}

/** The detail with this person's answer changed (list, counts and "my answer"). */
export function withDetailRsvp(
  detail: ClubMeetingDetail,
  userId: string,
  status: RsvpStatus | null,
  reason: string | null,
): ClubMeetingDetail {
  const previous = detail.my_rsvp?.status ?? null;
  const updatedAt = new Date().toISOString();
  const others = detail.rsvps.filter((rsvp) => rsvp.user_id !== userId);
  const counts = moveCount(detail.counts, previous, status);
  counts.pending = Math.max(0, detail.counts.pending + (previous ? 1 : 0) - (status ? 1 : 0));
  return {
    ...detail,
    my_rsvp: status ? { status, reason, updated_at: updatedAt } : null,
    rsvps: status ? [...others, { user_id: userId, status, reason, updated_at: updatedAt }] : others,
    counts,
  };
}

/** The detail with this person's "posso" on one suggestion changed. */
export function withOptionVote(
  detail: ClubMeetingDetail,
  optionId: string,
  userId: string,
  available: boolean,
): ClubMeetingDetail {
  return {
    ...detail,
    options: detail.options.map((option) => {
      if (option.id !== optionId || option.mine === available) return option;
      const voters = option.voter_ids.filter((id) => id !== userId);
      const voter_ids = available ? [...voters, userId] : voters;
      return { ...option, mine: available, voter_ids, votes: voter_ids.length };
    }),
  };
}

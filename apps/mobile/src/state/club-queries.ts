import { useMutation, useQuery } from '@tanstack/react-query';
import type { CycleState } from '@clube-do-jogo/data';
import { withSummaryRsvp, type ClubMeetingSummary, type RsvpStatus } from '@clube-do-jogo/domain';
import { getMobileClubSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';

type AppContext = ReturnType<typeof useAppInternal>;

function meetingsKey(context: AppContext) {
  return ['club-meetings', context.sessionEpoch, context.userId, context.clubId] as const;
}

export function useClubCycles() {
  const context = useAppInternal();
  return useQuery<CycleState, Error>({
    queryKey: ['club-cycles', context.sessionEpoch, context.userId, context.clubId, context.isDemo],
    enabled: context.ready && Boolean(context.userId) && (context.isDemo || Boolean(context.clubId)),
    queryFn: () => context.dataClient.readCycles(context.isDemo),
  });
}

export function useClubMeetings() {
  const context = useAppInternal();
  return useQuery<ClubMeetingSummary[], Error>({
    queryKey: meetingsKey(context),
    enabled: context.ready && Boolean(context.userId) && Boolean(context.clubId) && !context.isDemo,
    staleTime: 60_000,
    queryFn: async () => {
      const supabase = getMobileClubSupabaseClient(context.clubId);
      if (!supabase) return [];
      const { data, error } = await supabase.rpc('club_meetings_overview', { target_club: context.clubId!, include_history: false });
      if (error) throw new Error('Não foi possível carregar os encontros.');
      return (data || []) as unknown as ClubMeetingSummary[];
    },
  });
}

export function useMeetingAnswer() {
  const context = useAppInternal();
  const key = meetingsKey(context);
  return useMutation<void, Error, { meetingId: string; status: RsvpStatus }, { previous?: ClubMeetingSummary[] }>({
    mutationFn: async ({ meetingId, status }) => {
      const supabase = getMobileClubSupabaseClient(context.clubId);
      const result = await supabase?.rpc('set_meeting_rsvp', { target_meeting: meetingId, rsvp_status: status });
      if (!result || result.error) throw new Error('Não foi possível registrar sua resposta.');
    },
    onMutate: async ({ meetingId, status }) => {
      await context.queryClient.cancelQueries({ queryKey: key });
      const previous = context.queryClient.getQueryData<ClubMeetingSummary[]>(key);
      if (previous) context.queryClient.setQueryData(key, withSummaryRsvp(previous, meetingId, status));
      return { previous };
    },
    onError: (_error, _variables, rollback) => {
      if (rollback?.previous) context.queryClient.setQueryData(key, rollback.previous);
    },
    onSettled: () => context.queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function nextMeeting(meetings: readonly ClubMeetingSummary[] | undefined): ClubMeetingSummary | null {
  if (!meetings?.length) return null;
  const now = Date.now();
  const scheduled = meetings
    .filter(meeting => meeting.status === 'scheduled' && meeting.starts_at && Date.parse(meeting.starts_at) >= now - 3 * 3600_000)
    .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!));
  return scheduled[0] ?? meetings.find(meeting => meeting.status === 'planning') ?? null;
}

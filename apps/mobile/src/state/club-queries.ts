import { useQuery } from '@tanstack/react-query';
import type { CycleState } from '@clube-do-jogo/data';
import type { ClubMeetingSummary } from '@clube-do-jogo/domain';
import { getMobileClubSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';

/** Every cycle of the active club, newest first, each with its game. */
export function useClubCycles() {
  const context = useAppInternal();
  return useQuery<CycleState, Error>({
    queryKey: ['club-cycles', context.sessionEpoch, context.userId, context.clubId, context.isDemo],
    enabled: context.ready && Boolean(context.userId) && (context.isDemo || Boolean(context.clubId)),
    queryFn: () => context.dataClient.readCycles(context.isDemo),
  });
}

/** The active club's meetings (same RPC as the web's Encontros). Empty in the demo. */
export function useClubMeetings() {
  const context = useAppInternal();
  return useQuery<ClubMeetingSummary[], Error>({
    queryKey: ['club-meetings', context.sessionEpoch, context.userId, context.clubId],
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

/** The next scheduled meeting, or the one being planned. */
export function nextMeeting(meetings: readonly ClubMeetingSummary[] | undefined): ClubMeetingSummary | null {
  if (!meetings?.length) return null;
  const now = Date.now();
  const scheduled = meetings
    .filter(meeting => meeting.status === 'scheduled' && meeting.starts_at && Date.parse(meeting.starts_at) >= now - 3 * 3600_000)
    .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!));
  return scheduled[0] ?? meetings.find(meeting => meeting.status === 'planning') ?? null;
}

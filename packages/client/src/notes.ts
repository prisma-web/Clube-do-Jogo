import { useQuery } from '@tanstack/react-query';
import { createNotesClient, fetchCyclePeriods, fetchGameNoteTimes, type NoteTime } from '@clube-do-jogo/data';
import type { LocalNote, NoteCyclePeriod } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession } from './session';

const NO_PERIODS: NoteCyclePeriod[] = [];

export function useNoteTimes(gameId: string) {
  const session = useClientSession();
  return useQuery<NoteTime[], Error>({
    queryKey: keys.noteTimes(session, gameId),
    enabled: session.ready && (!!session.userId || session.isDemo) && !!gameId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchGameNoteTimes(account(session), session.userId!, gameId)),
  });
}

export function useCyclePeriods(gameId: string, clubs: readonly { id: string; name: string }[]): NoteCyclePeriod[] {
  const session = useClientSession();
  const query = useQuery<NoteCyclePeriod[], Error>({
    queryKey: keys.cyclePeriods(session, gameId, clubs.map((club) => club.id)),
    enabled: session.ready && !session.isDemo && clubs.length > 0 && !!gameId,
    staleTime: 5 * 60_000,
    queryFn: () => fetchCyclePeriods(clubs, (clubId) => session.clubSupabase(clubId), gameId),
  });
  return query.data ?? NO_PERIODS;
}

export function useCycleNoteSnapshots(gameId: string, month: string) {
  const session = useClientSession();
  const clubId = session.dataClient.clubId;
  return useQuery<LocalNote[], Error>({
    queryKey: keys.noteSnapshots(session, gameId, month),
    enabled: session.ready && !!gameId && !!month,
    queryFn: () =>
      session.isDemo || !session.userId || !clubId
        ? Promise.resolve([])
        : createNotesClient({ supabase: session.clubSupabase(clubId), clubId }).read({ userId: session.userId, isDemo: false, gameId, snapshotMonth: month }),
  });
}

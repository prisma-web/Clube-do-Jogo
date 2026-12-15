import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createNotesClient, fetchCyclePeriods, fetchGameNoteTimes, readNoteImageUrls, type ApiTransport, type NoteTime } from '@clube-do-jogo/data';
import { noteImageKeys, type LocalNote, type NoteCyclePeriod, type NoteImageFields } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession } from './session';

const NO_PERIODS: NoteCyclePeriod[] = [];
const NO_URLS: ReadonlyMap<string, string> = new Map();
const NOTE_IMAGE_URLS_REFRESH_MS = 30 * 60_000;

export function useNoteImageUrls(api: ApiTransport | null, notes: readonly NoteImageFields[]): ReadonlyMap<string, string> {
  const session = useClientSession();
  const imageKeys = noteImageKeys(notes);
  const query = useQuery<ReadonlyMap<string, string>, Error>({
    queryKey: keys.noteImageUrls(session, imageKeys),
    enabled: session.ready && !session.isDemo && !!session.userId && !!api && imageKeys.length > 0,
    queryFn: () => readNoteImageUrls(api!, imageKeys),
    staleTime: NOTE_IMAGE_URLS_REFRESH_MS,
    refetchInterval: NOTE_IMAGE_URLS_REFRESH_MS,
    placeholderData: keepPreviousData,
  });
  return query.data ?? NO_URLS;
}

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
    queryFn: () => fetchCyclePeriods(clubs, (clubId) => session.dataPort(clubId)?.database ?? null, gameId),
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
        : createNotesClient({ port: session.dataPort(clubId), clubId }).read({ userId: session.userId, isDemo: false, gameId, snapshotMonth: month }),
  });
}

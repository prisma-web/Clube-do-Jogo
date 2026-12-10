import { useQuery } from '@tanstack/react-query';
import type { ClubMember, ClubPicture, CycleState } from '@clube-do-jogo/data';
import type { ClubArtSource, GameProgress, MonthClosing, PendingClubVotes, RankingItem, VoteParticipation, VotePrivacy } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';

const signedIn = (session: { ready: boolean; userId: string | null; isDemo: boolean }) => session.ready && (!!session.userId || session.isDemo);

export function useCycles() {
  const session = useClientSession();
  return useQuery<CycleState, Error>({
    queryKey: keys.cycles(session),
    enabled: signedIn(session) && (!!session.dataClient.clubId || session.isDemo),
    queryFn: () => session.dataClient.readCycles(session.isDemo),
    staleTime: 60_000,
  });
}

export function useRanking(month: string, historical: boolean, enabled = true) {
  const session = useClientSession();
  return useQuery<RankingItem[], Error>({
    queryKey: keys.ranking(session, month, historical),
    enabled: enabled && signedIn(session) && !!month,
    queryFn: () => session.dataClient.readRanking({ userId: session.userId ?? '', isDemo: session.isDemo, month, historical }),
    placeholderData: previous => previous,
  });
}

export function useVoteLimit() {
  const session = useClientSession();
  return useQuery<number | null, Error>({
    queryKey: keys.voteLimit(session),
    enabled: signedIn(session),
    queryFn: () => session.dataClient.readVoteLimit(session.isDemo),
    staleTime: 5 * 60_000,
  });
}

export function useVotePrivacy(enabled = true) {
  const session = useClientSession();
  return useQuery<VotePrivacy, Error>({
    queryKey: keys.votePrivacy(session),
    enabled: enabled && signedIn(session),
    queryFn: () => session.dataClient.readVotePrivacy(session.isDemo),
  });
}

export function useVoteParticipation(enabled = true) {
  const session = useClientSession();
  return useQuery<VoteParticipation, Error>({
    queryKey: keys.voteParticipation(session),
    enabled: enabled && signedIn(session),
    queryFn: () => session.dataClient.readVoteParticipation(session.isDemo),
  });
}

export function usePendingVotes() {
  const session = useClientSession();
  return useQuery<PendingClubVotes[], Error>({
    queryKey: keys.pendingVotes(session),
    enabled: signedIn(session),
    queryFn: () => session.dataClient.readPendingVotes(session.isDemo),
  });
}

export function useClassProgress(gameId: string | null | undefined, month: string, historical: boolean) {
  const session = useClientSession();
  return useQuery<GameProgress[], Error>({
    queryKey: keys.classProgress(session, gameId ?? '', month, historical),
    enabled: signedIn(session) && !!gameId,
    queryFn: () => session.dataClient.readProgress({ userId: session.userId ?? '', isDemo: session.isDemo, gameId: gameId!, month, historical }),
  });
}

export function useMonthClosing(month: string, enabled = true) {
  const session = useClientSession();
  return useQuery<MonthClosing | null, Error>({
    queryKey: keys.monthClosing(session, month),
    enabled: enabled && signedIn(session) && !!month,
    queryFn: () => session.dataClient.readMonthClosing({ userId: session.userId ?? '', isDemo: session.isDemo, month }),
  });
}

export function useClubMembers(manager: boolean) {
  const session = useClientSession();
  return useQuery<ClubMember[], Error>({
    queryKey: keys.members(session, manager),
    enabled: signedIn(session) && (!!session.dataClient.clubId || session.isDemo),
    queryFn: () => session.dataClient.readClubMembers({ userId: session.userId, isDemo: session.isDemo, manager }),
  });
}

export function useClubPicture(club: ClubArtSource | null | undefined) {
  const session = useClientSession();
  const version = club?.pictureVersion ?? '';
  const clubId = club?.id ?? '';
  const query = useQuery<ClubPicture | null, Error>({
    queryKey: keys.clubPicture(session, clubId, version),
    enabled: signedIn(session) && !!clubId && !!version,
    queryFn: () => session.dataClient.readClubPicture(clubId, session.isDemo),
    staleTime: Infinity,
  });
  return version ? query.data ?? null : null;
}

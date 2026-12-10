import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClubMember, ClubPicture, CycleState } from '@clube-do-jogo/data';
import { shiftMonth, voteBallot, type ClubArtSource, type GameProgress, type MonthClosing, type RankingItem, type VoteParticipation, type VotePrivacy } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';
import { voteLedger } from './votes';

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
  const ballot = month && !historical ? voteBallot(session.dataClient.clubId, session.userId, shiftMonth(month, 1)) : null;
  const read = () => session.dataClient.readRanking({ userId: session.userId ?? '', isDemo: session.isDemo, month, historical });
  const query = useQuery<RankingItem[], Error>({
    queryKey: keys.ranking(session, month, historical),
    enabled: enabled && signedIn(session) && !!month,
    queryFn: () => (ballot ? voteLedger.fetched(ballot, read) : read()),
    placeholderData: previous => previous,
  });
  const { dataUpdatedAt } = query;
  useEffect(() => {
    if (ballot && dataUpdatedAt) voteLedger.settle(ballot);
  }, [ballot, dataUpdatedAt]);
  return query;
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

const seenPrivacy = new Map<string, VotePrivacy['state']>();

export function useVotePrivacy(enabled = true) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const query = useQuery<VotePrivacy, Error>({
    queryKey: keys.votePrivacy(session),
    enabled: enabled && signedIn(session),
    queryFn: () => session.dataClient.readVotePrivacy(session.isDemo),
  });
  const state = query.data?.state;
  useEffect(() => {
    if (!state) return;
    const rankings = keys.rankings(session);
    const scope = JSON.stringify(rankings);
    const seen = seenPrivacy.get(scope);
    seenPrivacy.set(scope, state);
    if (seen && seen !== state) void queryClient.invalidateQueries({ queryKey: rankings });
  }, [queryClient, session, state]);
  return query;
}

export function useVoteParticipation(enabled = true) {
  const session = useClientSession();
  return useQuery<VoteParticipation, Error>({
    queryKey: keys.voteParticipation(session),
    enabled: enabled && signedIn(session),
    queryFn: () => session.dataClient.readVoteParticipation(session.isDemo),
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

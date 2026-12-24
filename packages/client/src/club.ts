import { useEffect } from 'react';
import { queryOptions, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ClubMember, ClubPicture, CycleArt, CycleState } from '@clube-do-jogo/data';
import { shiftMonth, voteBallot, type ClubArtSource, type GameProgress, type MonthClosing, type RankingItem, type VoteParticipation, type VotePrivacy } from '@clube-do-jogo/domain';
import { keys, type ClubScope } from './keys';
import { useClientSession, type ClientSession } from './session';
import { failQuery, QUERY_TIMES, staleTimeOf } from './query-cache';
import { voteLedger } from './votes';

const signedIn = (session: { ready: boolean; userId: string | null; isDemo: boolean }) => session.ready && (!!session.userId || session.isDemo);

export function useCycles() {
  const session = useClientSession();
  return useQuery<CycleState, Error>({
    queryKey: keys.cycles(session),
    enabled: signedIn(session) && (!!session.dataClient.clubId || session.isDemo),
    queryFn: () => session.dataClient.readCycles(session.isDemo),
    staleTime: QUERY_TIMES.staleTime,
    retryOnMount: ({ state }) => Date.now() - state.errorUpdatedAt > QUERY_TIMES.staleTime,
  });
}

export async function readSharedCycles(queryClient: QueryClient, scope: ClubScope, isCurrent: () => boolean): Promise<CycleState> {
  const queryKey = keys.cycles(scope);
  const startedAt = Date.now();
  try {
    const state = await scope.dataClient.readCycles(scope.isDemo);
    if (isCurrent()) queryClient.setQueryData(queryKey, state);
    return state;
  } catch (error) {
    if (isCurrent()) failQuery(queryClient, queryKey, error, startedAt);
    throw error;
  }
}

export function useCycleArt(month: string, enabled = true) {
  const session = useClientSession();
  return useQuery<CycleArt | null, Error>({
    queryKey: keys.cycleArt(session, month),
    enabled: enabled && signedIn(session) && !!month,
    queryFn: () => session.dataClient.readCycleArt(month, session.isDemo),
  });
}

const rankingBallot = (session: ClientSession, month: string, historical: boolean) =>
  month && !historical ? voteBallot(session.dataClient.clubId, session.userId, shiftMonth(month, 1)) : null;

export function rankingQuery(session: ClientSession, month: string, historical: boolean) {
  const ballot = rankingBallot(session, month, historical);
  const read = () => session.dataClient.readRanking({ userId: session.userId ?? '', isDemo: session.isDemo, month, historical });
  return queryOptions<RankingItem[], Error>({
    queryKey: keys.ranking(session, month, historical),
    enabled: signedIn(session) && !!month,
    queryFn: () => (ballot ? voteLedger.fetched(ballot, read) : read()),
  });
}

export function useRanking(month: string, historical: boolean, enabled = true, options: { keepPrevious?: boolean } = {}) {
  const session = useClientSession();
  const ranking = rankingQuery(session, month, historical);
  const ballot = rankingBallot(session, month, historical);
  const query = useQuery<RankingItem[], Error>({
    ...ranking,
    enabled: enabled && ranking.enabled === true,
    placeholderData: options.keepPrevious === false ? undefined : previous => previous,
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

export function useVotePrivacy(enabled = true, options: { staleTime?: number } = {}) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const query = useQuery<VotePrivacy, Error>({
    queryKey: keys.votePrivacy(session),
    enabled: enabled && signedIn(session),
    queryFn: () => session.dataClient.readVotePrivacy(session.isDemo),
    ...staleTimeOf(options),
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

export function useVoteParticipation(enabled = true, options: { staleTime?: number } = {}) {
  const session = useClientSession();
  return useQuery<VoteParticipation, Error>({
    queryKey: keys.voteParticipation(session),
    enabled: enabled && signedIn(session),
    queryFn: () => session.dataClient.readVoteParticipation(session.isDemo),
    ...staleTimeOf(options),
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

export function clubMembersQuery(session: ClientSession, manager: boolean) {
  return queryOptions<ClubMember[], Error>({
    queryKey: keys.members(session, manager),
    enabled: signedIn(session) && (!!session.dataClient.clubId || session.isDemo),
    queryFn: () => session.dataClient.readClubMembers({ userId: session.userId, isDemo: session.isDemo, manager }),
  });
}

export function useClubMembers(manager: boolean, options: { enabled?: boolean; staleTime?: number } = {}) {
  const session = useClientSession();
  const members = clubMembersQuery(session, manager);
  return useQuery<ClubMember[], Error>({
    ...members,
    enabled: options.enabled !== false && members.enabled === true,
    ...staleTimeOf(options),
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

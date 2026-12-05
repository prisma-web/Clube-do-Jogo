import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  useMutation,
  useQueries,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  OPEN_VOTE_PRIVACY,
  privacyForMonth,
  shiftMonth,
  votesHidden,
  votesLocked,
  voteFailed,
  voteSaved,
  voteStarted,
  type VoteLedger,
} from '@clube-do-jogo/domain';
import type {
  DiscoverItem,
  DiscoverSource,
  Game,
  GameProgress,
  LibraryGame,
  PendingClubVotes,
  Profile,
  ProfileWithGames,
  RankingItem,
  VoteChoice,
  VoteParticipant,
  VoteParticipation,
  VotePrivacy,
  VoteReason,
} from '@clube-do-jogo/domain';
import { apiRoutes, normalizeSearchQuery, uniqueTopic, type ApiRequestBody } from '@clube-do-jogo/data';
import { createMobileApiTransport, getMobileClubSupabaseClient, getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';
import { isNewVote, optimisticRanking } from './optimistic-ranking';
import { voteLedgerStore } from './vote-ledger';
import { batchById } from './batch-by-id';

function notifyRankingLeaderPush(clubId: string, voteMonth: string, previousLeaderId: string | null, leaderId: string | null) {
  const transport = createMobileApiTransport(getMobileSupabaseClient());
  void transport.request(apiRoutes.pushRankingLeader.path, {
    method: apiRoutes.pushRankingLeader.method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clubId, voteMonth, previousLeaderId, leaderId } satisfies ApiRequestBody<'pushRankingLeader'>),
  }).catch(() => {});
}

function notifyVotingThreshold(clubId: string, voteMonth: string, gameId: string) {
  const transport = createMobileApiTransport(getMobileSupabaseClient());
  void transport.request(apiRoutes.pushVotingThreshold.path, {
    method: apiRoutes.pushVotingThreshold.method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clubId, action: 'vote-saved', voteMonth, gameId } satisfies ApiRequestBody<'pushVotingThreshold'>),
  }).catch(() => {});
}

type VoteVariables = {
  gameId: string;
  game?: Game;
  choice: VoteChoice | null;
  reason?: VoteReason | null;
  reasonText?: string;
};

type BacklogVariables = { gameId: string; inBacklog: boolean };

function requireUser(userId: string | null) {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}

function hasClub(context: ReturnType<typeof useAppInternal>) {
  return context.isDemo || Boolean(context.clubId);
}

function requireLive(isHistorical: boolean) {
  if (isHistorical) throw new Error('O histórico é somente leitura.');
}

function rankingKey(context: ReturnType<typeof useAppInternal>) {
  return ['ranking', context.sessionEpoch, context.userId, context.selectedMonth, context.isDemo, context.isHistorical] as const;
}

function voteBallot(context: ReturnType<typeof useAppInternal>) {
  return [context.sessionEpoch, context.userId, context.clubId, context.selectedMonth, context.isDemo].join(':');
}

export function useVoteLedger(): VoteLedger {
  const ballot = voteBallot(useAppInternal());
  const getSnapshot = () => voteLedgerStore.get(ballot);
  return useSyncExternalStore(voteLedgerStore.subscribe, getSnapshot, getSnapshot);
}

function votePrivacyKey(context: ReturnType<typeof useAppInternal>) {
  return ['vote-privacy', context.sessionEpoch, context.userId, context.clubId, context.isDemo] as const;
}

function currentPrivacy(context: ReturnType<typeof useAppInternal>) {
  const data = context.queryClient.getQueryData<VotePrivacy>(votePrivacyKey(context)) ?? OPEN_VOTE_PRIVACY;
  return privacyForMonth(data, shiftMonth(context.selectedMonth, 1));
}

function invalidateVoting(context: ReturnType<typeof useAppInternal>) {
  void context.queryClient.invalidateQueries({ queryKey: ['vote-privacy', context.sessionEpoch] });
  void context.queryClient.invalidateQueries({ queryKey: ['ranking', context.sessionEpoch] });
  void context.queryClient.invalidateQueries({ queryKey: ['pending-votes', context.sessionEpoch] });
}

function libraryKey(context: ReturnType<typeof useAppInternal>, profileId: string) {
  return ['library', context.sessionEpoch, context.userId, profileId, shiftMonth(context.selectedMonth, 1), context.isDemo] as const;
}

export function progressQueryKey(context: Pick<ReturnType<typeof useAppInternal>, 'sessionEpoch' | 'userId' | 'isDemo'>, gameId: string, snapshotMonth: string | null = null) {
  return ['progress', context.sessionEpoch, context.userId, snapshotMonth, gameId, context.isDemo] as const;
}

function profileForVote(profile: Profile | null, input: VoteVariables): VoteParticipant {
  return {
    ...(profile || { id: 'current-user', name: 'Você', avatar_url: null }),
    reason: input.reason || null,
    reasonText: input.reasonText?.trim() || null,
  };
}

function rebuildLibrary(data: ProfileWithGames, library: LibraryGame[]) {
  return {
    ...data,
    library,
    backlog: library.filter(item => item.inBacklog).map(item => item.game),
    completed: library.filter(item => item.progress?.status === 'finished').map(item => item.game),
    favorites: library.filter(item => item.favorite).map(item => item.game),
  };
}

export function useRanking(): UseQueryResult<RankingItem[], Error> {
  const context = useAppInternal();
  const userId = context.userId;
  return useQuery<RankingItem[], Error>({
    queryKey: rankingKey(context),
    enabled: context.ready && Boolean(userId) && hasClub(context),
    queryFn: () => context.dataClient.readRanking({
      userId: requireUser(userId),
      isDemo: context.isDemo,
      month: context.selectedMonth,
      historical: context.isHistorical,
    }),
  });
}

export function useVotePrivacy() {
  const context = useAppInternal();
  const { clubId, isDemo, sessionEpoch, queryClient } = context;
  const enabled = context.ready && Boolean(context.userId) && hasClub(context);
  const query = useQuery<VotePrivacy, Error>({
    queryKey: votePrivacyKey(context),
    enabled,
    queryFn: () => context.dataClient.readVotePrivacy(isDemo),
  });

  useEffect(() => {
    if (!enabled || isDemo || !clubId) return undefined;
    const supabase = getMobileClubSupabaseClient(clubId);
    if (!supabase) return undefined;
    const channel = supabase
      .channel(uniqueTopic(`vote-privacy:${clubId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'club_settings', filter: `club_id=eq.${clubId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['vote-privacy', sessionEpoch] });
        void queryClient.invalidateQueries({ queryKey: ['ranking', sessionEpoch] });
      })
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [clubId, enabled, isDemo, queryClient, sessionEpoch]);

  const privacy = privacyForMonth(query.data ?? OPEN_VOTE_PRIVACY, shiftMonth(context.selectedMonth, 1));
  return {
    secret: query.data?.secret ?? false,
    hidden: votesHidden(privacy),
    locked: votesLocked(privacy),
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}

export function useSetVotesRevealed(): UseMutationResult<VotePrivacy, Error, boolean> {
  const context = useAppInternal();
  return useMutation<VotePrivacy, Error, boolean>({
    mutationFn: revealed => context.dataClient.setVotesRevealed(revealed),
    onSuccess: privacy => context.queryClient.setQueryData(votePrivacyKey(context), privacy),
    onSettled: () => invalidateVoting(context),
  });
}

export function useSetSecretVoting(): UseMutationResult<void, Error, boolean> {
  const context = useAppInternal();
  return useMutation<void, Error, boolean>({
    mutationFn: enabled => context.dataClient.setSecretVoting(enabled),
    onSettled: () => invalidateVoting(context),
  });
}

export function useVoteParticipation(): UseQueryResult<VoteParticipation, Error> {
  const context = useAppInternal();
  return useQuery<VoteParticipation, Error>({
    queryKey: ['vote-participation', context.sessionEpoch, context.userId, context.clubId, context.selectedMonth, context.isDemo],
    enabled: context.ready && Boolean(context.userId) && hasClub(context),
    queryFn: () => context.dataClient.readVoteParticipation(context.isDemo),
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

export function usePendingVotes(): UseQueryResult<PendingClubVotes[], Error> {
  const context = useAppInternal();
  return useQuery<PendingClubVotes[], Error>({
    queryKey: ['pending-votes', context.sessionEpoch, context.userId, context.isDemo],
    enabled: context.ready && Boolean(context.userId),
    queryFn: () => context.dataClient.readPendingVotes(context.isDemo),
    staleTime: 30_000,
  });
}

export function useGameOfMonth(month?: string): UseQueryResult<Game | null, Error> {
  const context = useAppInternal();
  const userId = context.userId;
  const selectedMonth = month || context.selectedMonth;
  return useQuery<Game | null, Error>({
    queryKey: ['game-of-month', context.sessionEpoch, userId, selectedMonth, context.isDemo],
    enabled: context.ready && Boolean(userId) && hasClub(context),
    queryFn: () => context.dataClient.readGameOfMonth({
      userId: requireUser(userId),
      isDemo: context.isDemo,
      month: selectedMonth,
    }),
  });
}

export function useGame(gameId: string): UseQueryResult<Game | null, Error> {
  const context = useAppInternal();
  const userId = context.userId;
  return useQuery<Game | null, Error>({
    queryKey: ['game', context.sessionEpoch, userId, gameId, context.isDemo],
    enabled: context.ready && Boolean(userId) && Boolean(gameId),
    queryFn: () => context.dataClient.readGame({ userId: requireUser(userId), isDemo: context.isDemo, gameId }),
  });
}

const SCREENSHOTS_STALE_MS = 60 * 60 * 1000;

export function useGameScreenshots(gameIds: readonly string[]): ReadonlyMap<string, readonly string[] | null> {
  const context = useAppInternal();
  const { dataClient, isDemo } = context;
  const read = useMemo(
    () => batchById<readonly string[]>(ids => dataClient.readGameScreenshots({ isDemo, gameIds: ids }), []),
    [dataClient, isDemo],
  );
  return useQueries({
    queries: gameIds.map(gameId => ({
      queryKey: ['game-screenshots', context.sessionEpoch, gameId, isDemo],
      enabled: context.ready && Boolean(context.userId),
      staleTime: SCREENSHOTS_STALE_MS,
      queryFn: () => read(gameId),
    })),
    combine: results => new Map(gameIds.map((gameId, index) => {
      const result = results[index];
      return [gameId, result?.isError ? [] : result?.data ?? null] as const;
    })),
  });
}

export function useLibrary(profileId?: string): UseQueryResult<ProfileWithGames, Error> {
  const context = useAppInternal();
  const targetId = profileId || context.userId;
  return useQuery<ProfileWithGames, Error>({
    queryKey: libraryKey(context, targetId || 'anonymous'),
    enabled: context.ready && Boolean(targetId),
    queryFn: () => context.dataClient.readLibrary({
      userId: requireUser(context.userId),
      profileId: requireUser(targetId),
      isDemo: context.isDemo,
      voteMonth: shiftMonth(context.selectedMonth, 1),
    }),
  });
}

export function useProgress(gameId: string, options?: { snapshotMonth?: string | null }): UseQueryResult<GameProgress[], Error> {
  const context = useAppInternal();
  const userId = context.userId;
  const snapshotMonth = options?.snapshotMonth || null;
  return useQuery<GameProgress[], Error>({
    queryKey: progressQueryKey(context, gameId, snapshotMonth),
    enabled: context.ready && Boolean(userId) && Boolean(gameId),
    queryFn: () => context.dataClient.readProgress({
      userId: requireUser(userId),
      isDemo: context.isDemo,
      gameId,
      month: snapshotMonth ?? undefined,
      historical: Boolean(snapshotMonth),
    }),
  });
}

export function useVote(): UseMutationResult<void, Error, VoteVariables> {
  const context = useAppInternal();
  const epoch = context.sessionEpoch;
  const key = rankingKey(context);
  const ballot = voteBallot(context);
  return useMutation<void, Error, VoteVariables, { previous?: RankingItem[]; queryKey: ReturnType<typeof rankingKey>; previousLeaderId: string | null; nextLeaderId: string | null; newVote: boolean }>({
    mutationFn: input => {
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      const userId = requireUser(context.userId);
      requireLive(context.isHistorical);
      return context.dataClient.setVote({
        userId,
        isDemo: context.isDemo,
        month: context.selectedMonth,
        historical: context.isHistorical,
        gameId: input.gameId,
        choice: input.choice,
        reason: input.reason,
        reasonText: input.reasonText,
      });
    },
    onMutate: async input => {
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      requireUser(context.userId);
      requireLive(context.isHistorical);
      await context.queryClient.cancelQueries({ queryKey: key });
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      const previous = context.queryClient.getQueryData<RankingItem[]>(key);
      const privacy = currentPrivacy(context);
      const hidden = votesHidden(privacy);
      const next = votesLocked(privacy)
        ? previous
        : optimisticRanking(previous, input, profileForVote(context.profile, input), context.dataClient.rankingFormula, { keepEmpty: hidden });
      context.queryClient.setQueryData(key, next);
      voteLedgerStore.update(ballot, ledger => voteStarted(ledger, input.gameId, input.choice));
      return {
        previous,
        queryKey: key,
        previousLeaderId: hidden ? null : previous?.[0]?.game.id || null,
        nextLeaderId: hidden ? null : next?.[0]?.game.id || null,
        newVote: isNewVote(previous, input),
      };
    },
    onSuccess: (_data, input, mutationContext) => {
      voteLedgerStore.update(ballot, ledger => voteSaved(ledger, input.gameId, input.choice));
      if (!context.isSessionCurrent(epoch) || !mutationContext || context.isDemo || !context.clubId) return;
      if (mutationContext.newVote) notifyVotingThreshold(context.clubId, shiftMonth(context.selectedMonth, 1), input.gameId);
      const { previousLeaderId, nextLeaderId } = mutationContext;
      if (previousLeaderId === nextLeaderId) return;
      notifyRankingLeaderPush(context.clubId, shiftMonth(context.selectedMonth, 1), previousLeaderId, nextLeaderId);
    },
    onError: (_error, input, rollback) => {
      if (rollback) voteLedgerStore.update(ballot, ledger => voteFailed(ledger, input.gameId));
      if (context.isSessionCurrent(epoch) && rollback?.previous) context.queryClient.setQueryData(rollback.queryKey, rollback.previous);
    },
    onSettled: () => {
      if (!context.isSessionCurrent(epoch)) return;
      invalidateVoting(context);
      void context.queryClient.invalidateQueries({ queryKey: ['library', context.sessionEpoch] });
    },
  });
}

export function useBacklog(): UseMutationResult<void, Error, BacklogVariables> {
  const context = useAppInternal();
  const epoch = context.sessionEpoch;
  const targetId = context.userId;
  const key = libraryKey(context, targetId || 'anonymous');
  return useMutation<void, Error, BacklogVariables, { previous?: ProfileWithGames; queryKey: ReturnType<typeof libraryKey> }>({
    mutationFn: input => {
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      return context.dataClient.setBacklog({ userId: requireUser(context.userId), isDemo: context.isDemo, ...input });
    },
    onMutate: async input => {
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      requireUser(context.userId);
      await context.queryClient.cancelQueries({ queryKey: key });
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      const previous = context.queryClient.getQueryData<ProfileWithGames>(key);
      if (previous) {
        const now = new Date().toISOString();
        const library = previous.library.map(item => item.game.id === input.gameId ? { ...item, inBacklog: input.inBacklog, updatedAt: now } : item);
        context.queryClient.setQueryData(key, rebuildLibrary(previous, library));
      }
      return { previous, queryKey: key };
    },
    onError: (_error, _input, rollback) => {
      if (context.isSessionCurrent(epoch) && rollback?.previous) context.queryClient.setQueryData(rollback.queryKey, rollback.previous);
    },
    onSettled: () => {
      if (!context.isSessionCurrent(epoch)) return;
      void context.queryClient.invalidateQueries({ queryKey: key });
      void context.queryClient.invalidateQueries({ queryKey: ['ranking', context.sessionEpoch] });
    },
  });
}

export function useDiscovery(source: DiscoverSource, search?: string): UseQueryResult<DiscoverItem[], Error> {
  const context = useAppInternal();
  const userId = context.userId;
  const month = shiftMonth(context.selectedMonth, 1);
  return useQuery<DiscoverItem[], Error>({
    queryKey: ['discovery', context.sessionEpoch, userId, context.selectedMonth, source, search?.trim() || '', context.isDemo],
    enabled: context.ready && Boolean(userId),
    queryFn: () => context.dataClient.readDiscovery({
      userId: requireUser(userId),
      isDemo: context.isDemo,
      source,
      search,
      month,
    }),
  });
}

export function useGameSearch(query: string): UseQueryResult<Game[], Error> {
  const context = useAppInternal();
  const userId = context.userId;
  const normalized = normalizeSearchQuery(query);
  return useQuery<Game[], Error>({
    queryKey: ['game-search', context.sessionEpoch, userId, normalized, context.isDemo],
    enabled: context.ready && Boolean(userId) && Boolean(normalized),
    staleTime: 60_000,
    queryFn: () => context.dataClient.searchGames({
      userId: requireUser(userId),
      isDemo: context.isDemo,
      query: normalized,
    }),
  });
}

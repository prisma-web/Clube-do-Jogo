import { useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { voteEffectsGeneration, type VoteEffectsContext } from '@clube-do-jogo/data';
import {
  applyVoteOutcome,
  clubErrorMessage,
  createVoteLedgerStore,
  isVoteLimitError,
  optimisticRanking,
  rankedVoteEffects,
  revertVote,
  shiftMonth,
  trackVote,
  voteBallot,
  votingTabLabels,
  type Game,
  type RankingItem,
  type VoteChoice,
  type VoteLedger,
  type VoteParticipant,
  type VoteReason,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { writeQuery } from './query-cache';
import { useClientSession, type ClientSession } from './session';

export const voteLedger = createVoteLedgerStore();

export function useVoteLedger(ballot: string): VoteLedger {
  const read = () => voteLedger.get(ballot);
  return useSyncExternalStore(voteLedger.subscribe, read, read);
}

export interface VoteActionsInput {
  month: string;
  hidden: boolean;
  me: VoteParticipant;
}

export interface QuickVoteResult {
  saved: boolean;
  limitReached: boolean;
  error: unknown;
}

type Ranking = RankingItem[] | undefined;

export function useVoteActions(input: VoteActionsInput) {
  return voteActions(useClientSession(), useQueryClient(), input);
}

export function voteActions(session: ClientSession, queryClient: QueryClient, { month, hidden, me }: VoteActionsInput) {
  const { dataClient, isDemo, userId, notify } = session;
  const key = keys.ranking(session, month, false);
  const voteMonth = shiftMonth(month, 1);
  const ballot = voteBallot(dataClient.clubId, userId, voteMonth);
  const formula = dataClient.rankingFormula;

  const read = () => queryClient.getQueryData<RankingItem[]>(key) ?? [];
  const write = (change: (current: Ranking) => RankingItem[]) => writeQuery<RankingItem[]>(queryClient, key, change);
  const voter = (reason?: VoteReason | null, reasonText?: string | null): VoteParticipant => ({ ...me, reason: reason ?? null, reasonText: reasonText ?? null });
  const fail = (error: unknown) => notify.show({ message: clubErrorMessage(error), tone: 'error' });

  async function save(gameId: string, choice: VoteChoice | null, reason: VoteReason | null, reasonText: string | null, context: VoteEffectsContext | null) {
    const write = { userId: userId ?? '', gameId, voteMonth, choice, reason, reasonText };
    const generation = voteEffectsGeneration();
    const result = await trackVote(voteLedger, ballot, gameId, choice, () => (context ? dataClient.castVote(write, context) : dataClient.undoVote(write)));
    if (!result.error && userId) dataClient.sendVoteSideEffects(userId, result.effects, generation);
    return result;
  }

  async function apply(game: Game, choice: VoteChoice | null, reason: VoteReason | null, reasonText: string | null, undo = false): Promise<boolean> {
    const previous = read();
    const previousRow = previous.find(row => row.game.id === game.id);
    const forward = (current: Ranking) =>
      optimisticRanking(current ?? [], { gameId: game.id, choice, game, addedAt: new Date().toISOString() }, voter(reason, reasonText), formula, { keepEmpty: hidden });
    const back = (current: Ranking) => revertVote(current ?? [], game.id, previousRow);
    const next = forward(previous);
    write(forward);
    if (isDemo) {
      await dataClient.setVote({ userId: userId ?? '', isDemo, month, gameId: game.id, choice, reason, reasonText: reasonText ?? undefined });
      return true;
    }
    try {
      const result = await save(game.id, choice, reason, reasonText, undo ? null : {
        previousChoice: previousRow?.myChoice ?? null,
        ranking: { previous, next, hidden },
      });
      if (result.error) throw result.error;
      const outcome = result.outcome;
      if (outcome) write(current => applyVoteOutcome(current ?? [], outcome, formula));
      if (hidden && (!outcome || choice === null)) void queryClient.invalidateQueries({ queryKey: key });
      return true;
    } catch (error) {
      write(back);
      fail(error);
      return false;
    }
  }

  async function setPreference(item: RankingItem, choice: VoteChoice | null, reason: VoteReason | null = null, reasonText: string | null = null) {
    const before = item.myChoice;
    const saved = await apply(item.game, choice, reason, reasonText);
    if (!saved || choice || !before) return;
    notify.show({
      message: votingTabLabels.voteRemoved(item.game.title),
      undo: () => void apply(item.game, before, item.myReason ?? null, item.myReasonText ?? null, true),
    });
  }

  async function addGame(game: Game, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null) {
    const existing = read().find(row => row.game.id === game.id);
    if (existing) return setPreference(existing, choice, reason, reasonText);
    if (await apply(game, choice, reason, reasonText)) notify.show({ message: votingTabLabels.gameAdded(game.title) });
  }

  async function quickVote(item: RankingItem, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null): Promise<QuickVoteResult> {
    if (isDemo) {
      await apply(item.game, choice, reason, reasonText);
      return { saved: true, limitReached: false, error: null };
    }
    const context = rankedVoteEffects(read(), { gameId: item.game.id, choice }, voter(reason, reasonText), formula, hidden);
    try {
      const result = await save(item.game.id, choice, reason, reasonText, context);
      return { saved: !result.error, limitReached: isVoteLimitError(result.error), error: result.error };
    } catch (error) {
      return { saved: false, limitReached: isVoteLimitError(error), error };
    }
  }

  async function addToMyGames(item: RankingItem) {
    if (item.inBacklog) return;
    const mark = (inBacklog: boolean) => (current: Ranking) => (current ?? []).map(row => (row.game.id === item.game.id ? { ...row, inBacklog } : row));
    const backlog = async (inBacklog: boolean) => {
      write(mark(inBacklog));
      try {
        await dataClient.setBacklog({ userId: userId ?? '', isDemo, gameId: item.game.id, inBacklog });
        return true;
      } catch (error) {
        write(mark(!inBacklog));
        fail(error);
        return false;
      }
    };
    if (await backlog(true)) notify.show({ message: votingTabLabels.addedToMyGames, undo: () => void backlog(false) });
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  return { ballot, voteMonth, setPreference, addGame, quickVote, addToMyGames, refresh };
}

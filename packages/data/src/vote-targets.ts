import {
  addToVoteOutcomeForError,
  addToVoteTarget,
  parseVotePrivacy,
  type AddToVoteOutcome,
  type AddToVoteTarget,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { voteRow } from './client';
import { describeServerError } from './errors';
import type { DataSupabaseClient } from './supabase';

export interface AddToVoteScope {
  clubId: string;
  userId: string;
  gameId: string;
}

export async function readAddToVoteTarget(supabase: DataSupabaseClient, scope: AddToVoteScope): Promise<AddToVoteTarget> {
  const [cycle, privacy, capabilities] = await Promise.all([
    supabase
      .from('club_cycles')
      .select('month')
      .eq('club_id', scope.clubId)
      .eq('status', 'active')
      .order('month', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc('club_vote_privacy', { target_club: scope.clubId }),
    supabase.rpc('club_capabilities', { target_club: scope.clubId }),
  ]);
  if (cycle.error) throw cycle.error;
  if (privacy.error) throw privacy.error;
  if (capabilities.error) throw capabilities.error;
  const activeCycleMonth = (cycle.data?.month as string | undefined) ?? null;
  const base = {
    clubId: scope.clubId,
    gameId: scope.gameId,
    activeCycleMonth,
    privacy: parseVotePrivacy(privacy.data),
    maxVotesPerMember: (capabilities.data as { max_votes_per_member?: unknown } | null)?.max_votes_per_member,
  };
  const empty = addToVoteTarget({ ...base, myVotes: [] });
  if (!empty.voteMonth) return empty;
  const votes = await supabase
    .from('votes')
    .select('game_id, choice')
    .eq('club_id', scope.clubId)
    .eq('user_id', scope.userId)
    .eq('vote_month', empty.voteMonth);
  if (votes.error) throw votes.error;
  return addToVoteTarget({ ...base, myVotes: (votes.data ?? []) as Array<{ game_id: string; choice: VoteChoice }> });
}

export function addToVoteRefusal(error: unknown): AddToVoteOutcome {
  const described = describeServerError(error)?.code;
  if (described) return addToVoteOutcomeForError(described);
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code ? addToVoteOutcomeForError(code) : 'failed';
}

export async function addGameToClubVote(
  supabase: DataSupabaseClient,
  scope: AddToVoteScope & { voteMonth: string },
): Promise<{ outcome: AddToVoteOutcome; error: unknown }> {
  const { error } = await supabase
    .from('votes')
    .insert(voteRow({ clubId: scope.clubId, userId: scope.userId, gameId: scope.gameId, voteMonth: scope.voteMonth, choice: 'would_play' }));
  return error ? { outcome: addToVoteRefusal(error), error } : { outcome: 'added', error: null };
}

export async function removeGameFromClubVote(
  supabase: DataSupabaseClient,
  scope: AddToVoteScope & { voteMonth: string },
): Promise<{ error: unknown }> {
  const { error } = await supabase
    .from('votes')
    .delete()
    .eq('club_id', scope.clubId)
    .eq('user_id', scope.userId)
    .eq('game_id', scope.gameId)
    .eq('vote_month', scope.voteMonth)
    .eq('choice', 'would_play');
  return { error };
}

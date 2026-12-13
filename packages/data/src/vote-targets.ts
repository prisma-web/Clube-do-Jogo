import {
  addToVoteOutcomeForError,
  addToVoteTarget,
  parseVotePrivacy,
  type AddToVoteOutcome,
  type AddToVoteTarget,
  type VoteChoice,
  type VoteSideEffect,
  voteSideEffects,
} from '@clube-do-jogo/domain';
import { apiRoutes, type ApiRequestBody } from './api-contracts';
import type { ApiTransport } from './api';
import { voteRow } from './vote-row';
import { readClubVoteLimit } from './vote-limit';
import { describeServerError } from './errors';
import type { DataSupabaseClient } from './supabase';

export interface AddToVoteScope {
  clubId: string;
  userId: string;
  gameId: string;
}

export type VoteSideEffectRequest =
  | { route: 'pushRankingLeader'; body: ApiRequestBody<'pushRankingLeader'> }
  | { route: 'pushVotingThreshold'; body: ApiRequestBody<'pushVotingThreshold'> };

export const VOTE_EFFECT_SETTLE_MS = 4000;
export const MAX_THRESHOLD_GAMES = 50;

export function voteSideEffectRequest(effect: VoteSideEffect): VoteSideEffectRequest {
  if (effect.kind === 'ranking-leader') {
    const { clubId, voteMonth, previousLeaderId, leaderId } = effect;
    return { route: 'pushRankingLeader', body: { clubId, voteMonth, previousLeaderId, leaderId } };
  }
  const { clubId, voteMonth, gameId } = effect;
  return { route: 'pushVotingThreshold', body: { clubId, action: 'vote-saved', voteMonth, gameId } };
}

function post({ route, body }: VoteSideEffectRequest, transport: ApiTransport): void {
  void transport.request(apiRoutes[route].path, {
    method: apiRoutes[route].method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

const settling = new Map<string, { gameIds: string[]; timer: ReturnType<typeof setTimeout> }>();
let effectsGeneration = 0;

export function voteEffectsGeneration(): number {
  return effectsGeneration;
}

function cancelSettling(key: string): string[] {
  const entry = settling.get(key);
  if (!entry) return [];
  clearTimeout(entry.timer);
  settling.delete(key);
  return entry.gameIds;
}

function settle(key: string, gameIds: string[], send: () => void): void {
  const timer = setTimeout(() => {
    settling.delete(key);
    send();
  }, VOTE_EFFECT_SETTLE_MS);
  settling.set(key, { gameIds, timer });
}

export function clearPendingVoteEffects(): void {
  effectsGeneration += 1;
  for (const { timer } of settling.values()) clearTimeout(timer);
  settling.clear();
}

export function sendVoteSideEffects(transport: ApiTransport, userId: string, effects: readonly VoteSideEffect[], generation: number): void {
  if (generation !== effectsGeneration) return;
  const dispatch = (request: VoteSideEffectRequest) => {
    if (generation === effectsGeneration) post(request, transport);
  };
  for (const effect of effects) {
    const { clubId, voteMonth } = effect;
    const key = `${effect.kind}:${userId}:${clubId}:${voteMonth}`;
    if (effect.kind === 'ranking-leader') {
      const { previousLeaderId, leaderId } = effect;
      cancelSettling(key);
      if (previousLeaderId === leaderId) settle(key, [], () => dispatch({ route: 'pushRankingLeader', body: { clubId, voteMonth, previousLeaderId, leaderId: null } }));
      else dispatch(voteSideEffectRequest(effect));
      continue;
    }
    const { gameId } = effect;
    const gameIds = [...cancelSettling(key).filter(id => id !== gameId), gameId];
    const send = () => dispatch({ route: 'pushVotingThreshold', body: { clubId, action: 'vote-saved', voteMonth, gameId, gameIds } });
    if (gameIds.length >= MAX_THRESHOLD_GAMES) send();
    else settle(key, gameIds, send);
  }
}

export function sendQuickVotingPresence(transport: ApiTransport, body: { clubId: string; voteMonth: string; action: 'opened' | 'closed' }): void {
  post({ route: 'pushVotingThreshold', body }, transport);
}

export async function readAddToVoteTarget(supabase: DataSupabaseClient, scope: AddToVoteScope): Promise<AddToVoteTarget> {
  const [cycle, privacy, voteLimit] = await Promise.all([
    supabase
      .from('club_cycles')
      .select('month')
      .eq('club_id', scope.clubId)
      .eq('status', 'active')
      .order('month', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc('club_vote_privacy', { target_club: scope.clubId }),
    readClubVoteLimit(supabase, scope.clubId),
  ]);
  if (cycle.error) throw cycle.error;
  if (privacy.error) throw privacy.error;
  const activeCycleMonth = (cycle.data?.month as string | undefined) ?? null;
  const base = {
    clubId: scope.clubId,
    gameId: scope.gameId,
    activeCycleMonth,
    privacy: parseVotePrivacy(privacy.data),
    maxVotesPerMember: voteLimit,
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
): Promise<{ outcome: AddToVoteOutcome; error: unknown; effects: VoteSideEffect[] }> {
  const { error } = await supabase
    .from('votes')
    .insert(voteRow({ clubId: scope.clubId, userId: scope.userId, gameId: scope.gameId, voteMonth: scope.voteMonth, choice: 'would_play' }));
  if (error) return { outcome: addToVoteRefusal(error), error, effects: [] };
  const effects = voteSideEffects({ clubId: scope.clubId, voteMonth: scope.voteMonth, gameId: scope.gameId, choice: 'would_play', previousChoice: null });
  return { outcome: 'added', error: null, effects };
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

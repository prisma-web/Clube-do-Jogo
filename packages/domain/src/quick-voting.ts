import type { VoteChoice } from './types';

export interface QuickVotingRound {
  readonly key: string;
  readonly reviewed: ReadonlySet<string>;
}

export function quickVotingRound(key: string): QuickVotingRound {
  return { key, reviewed: new Set() };
}

export function roundForKey(round: QuickVotingRound, key: string): QuickVotingRound {
  return round.key === key ? round : quickVotingRound(key);
}

export function answerInRound(round: QuickVotingRound, gameId: string): QuickVotingRound {
  return round.reviewed.has(gameId) ? round : { ...round, reviewed: new Set([...round.reviewed, gameId]) };
}

export function undoInRound(round: QuickVotingRound, gameId: string): QuickVotingRound {
  if (!round.reviewed.has(gameId)) return round;
  const reviewed = new Set(round.reviewed);
  reviewed.delete(gameId);
  return { ...round, reviewed };
}

export const SWIPE_X = 96;
export const SWIPE_DOWN = 110;
export const FLING_VELOCITY = 900;
export const FLING_MIN = 32;

export function releaseChoice(dx: number, dy: number, vx: number, vy: number): VoteChoice | null {
  'worklet';
  if (Math.abs(dy) > Math.abs(dx)) {
    return dy > SWIPE_DOWN || (vy > FLING_VELOCITY && dy > FLING_MIN) ? 'neutral' : null;
  }
  if (dx > SWIPE_X || (vx > FLING_VELOCITY && dx > FLING_MIN)) return 'would_play';
  if (dx < -SWIPE_X || (vx < -FLING_VELOCITY && dx < -FLING_MIN)) return 'would_not_play';
  return null;
}

const LEAN_START = 16;

function ramp(distance: number, full: number): number {
  'worklet';
  return Math.max(0, Math.min(1, (distance - LEAN_START) / (full - LEAN_START)));
}

export function quickVoteLean(choice: VoteChoice, dx: number, dy: number): number {
  'worklet';
  if (Math.abs(dy) > Math.abs(dx)) return choice === 'neutral' ? ramp(dy, SWIPE_DOWN) : 0;
  if (choice === 'would_play') return ramp(dx, SWIPE_X);
  if (choice === 'would_not_play') return ramp(-dx, SWIPE_X);
  return 0;
}

export function quickVoteFailedMessage(title: string, reason: string): string {
  return `O voto em “${title}” não foi salvo e a carta voltou para o topo. ${reason}`;
}

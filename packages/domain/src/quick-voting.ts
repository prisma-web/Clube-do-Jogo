import { clubTabHref } from './sections';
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

export function quickVotingPosition(round: QuickVotingRound, remaining: number): { position: number; total: number } {
  return { position: round.reviewed.size + 1, total: round.reviewed.size + remaining };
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

export const QUICK_VOTING_PARAM = 'rapida';
export const QUICK_VOTING_START = 'iniciar';

export function quickVotingStartHref(slug: string): string {
  return `${clubTabHref(slug, 'votacao')}&${QUICK_VOTING_PARAM}=${QUICK_VOTING_START}`;
}

export const QUICK_VOTING_REST_MS = 6 * 60 * 60 * 1000;

export function quickVotingClosedKey(userId: string, clubId: string): string {
  return `clube-do-jogo:quick-voting-closed:${userId}:${clubId}`;
}

export function parseQuickVotingClosedAt(raw: string | null | undefined): number | null {
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function quickVotingResting(closedAt: number | null, now: number): boolean {
  return closedAt !== null && Math.abs(now - closedAt) < QUICK_VOTING_REST_MS;
}

export function quickVotingOpensOnArrival(pending: number, closedAt: number | null, now: number): boolean {
  return pending > 0 && !quickVotingResting(closedAt, now);
}

import { quickDeckEntranceCards } from './quick-voting-card';
import type { QuickVotingRound } from './quick-voting';
import { parseQuickVotingClosedAt, quickVotingClosedKey } from './quick-voting';
import type { VoteChoice, VoteReason } from './types';

export const QUICK_DECK_STACK = [
  { x: 0, y: 0, rotate: 0, scale: 1 },
  { x: -8, y: 12, rotate: -3.5, scale: 0.95 },
  { x: 10, y: 22, rotate: 4, scale: 0.9 },
] as const;
export const QUICK_DECK_DIM = [0, 0.38, 0.6] as const;
export const QUICK_DECK_STACK_DEPTH = QUICK_DECK_STACK.length;
export const QUICK_DECK_ARC_RADIUS = 720;
export const QUICK_DECK_HOLD_X = -120;
export const QUICK_DECK_TILT = { x: 19, y: 15 } as const;
export const QUICK_DECK_FLIGHT_OVERSHOOT = 420;
export const QUICK_DECK_THROW = { minSpeed: 600, minDuration: 140, maxDuration: 420 } as const;

export type QuickDeckDirection = 'left' | 'right' | 'down';

export function quickDeckDirection(choice: VoteChoice): QuickDeckDirection {
  if (choice === 'would_play') return 'right';
  return choice === 'neutral' ? 'down' : 'left';
}

export function quickDeckCardRotation(x: number): number {
  'worklet';
  return (x / QUICK_DECK_ARC_RADIUS) * (180 / Math.PI);
}

export function quickDeckFlightTarget(
  direction: QuickDeckDirection,
  from: { x: number; y: number },
  viewport: { width: number; height: number },
): { x: number; y: number } {
  'worklet';
  if (direction === 'down') return { x: from.x * 1.4, y: viewport.height };
  const x = (direction === 'right' ? 1 : -1) * (viewport.width / 2 + QUICK_DECK_FLIGHT_OVERSHOOT);
  return { x, y: from.y + (x * x) / (2 * QUICK_DECK_ARC_RADIUS) / 3 };
}

export type QuickDeckEase = readonly [number, number, number, number];

export interface QuickDeckThrow {
  x: number;
  y: number;
  duration: number;
  easeX: QuickDeckEase;
  easeY: QuickDeckEase;
}

function throwEase(velocity: number, distance: number, duration: number): QuickDeckEase {
  'worklet';
  const slope = distance === 0 ? 1 : Math.max(0, Math.min(2, (velocity * duration) / (1000 * distance)));
  return [1 / 3, slope / 3, 2 / 3, (slope + 1) / 3];
}

export function quickDeckThrow(
  direction: Exclude<QuickDeckDirection, 'left'>,
  from: { x: number; y: number },
  velocity: { x: number; y: number },
  viewport: { width: number; height: number },
): QuickDeckThrow {
  'worklet';
  const target = quickDeckFlightTarget(direction, from, viewport);
  const along = direction === 'down' ? { x: velocity.x, y: Math.max(velocity.y, QUICK_DECK_THROW.minSpeed) } : { x: Math.max(velocity.x, QUICK_DECK_THROW.minSpeed), y: velocity.y };
  const main = direction === 'down' ? { distance: target.y - from.y, speed: along.y } : { distance: target.x - from.x, speed: along.x };
  const duration = Math.max(QUICK_DECK_THROW.minDuration, Math.min(QUICK_DECK_THROW.maxDuration, (1000 * Math.abs(main.distance)) / main.speed));
  return { x: target.x, y: target.y, duration, easeX: throwEase(along.x, target.x - from.x, duration), easeY: throwEase(along.y, target.y - from.y, duration) };
}

export function quickDeckWouldPlayLimit(voteLimit: number | null, learnedLimit: number | null): number | null {
  if (voteLimit === null) return learnedLimit;
  return learnedLimit === null ? voteLimit : Math.min(voteLimit, learnedLimit);
}

export function quickDeckWouldPlayBlocked(wouldPlayUsed: number, voteLimit: number | null, learnedLimit: number | null): boolean {
  const limit = quickDeckWouldPlayLimit(voteLimit, learnedLimit);
  return limit !== null && wouldPlayUsed >= limit;
}

export function learnedVoteLimit(serverCap: number | null, wouldPlayUsedBefore: number): number {
  return serverCap ?? Math.max(1, wouldPlayUsedBefore);
}

export type QuickDeckDecision = 'ignore' | 'hold' | 'refuse' | 'vote';

export function quickDeckDecision(input: {
  choice: VoteChoice;
  gameId: string;
  topId: string | null;
  idle: boolean;
  wouldPlayBlocked: boolean;
}): QuickDeckDecision {
  if (!input.idle || input.topId === null || input.gameId !== input.topId) return 'ignore';
  if (input.choice === 'would_not_play') return 'hold';
  if (input.choice === 'would_play' && input.wouldPlayBlocked) return 'refuse';
  return 'vote';
}

export type QuickDeckEntrance = 'waiting' | 'dealing' | 'dealt';

export interface QuickDeckFlight {
  readonly gameId: string;
  readonly choice: VoteChoice;
}

export interface QuickDeckLearnedLimit {
  readonly roundKey: string;
  readonly limit: number;
}

export interface QuickDeckState {
  readonly held: string | null;
  readonly outgoing: readonly QuickDeckFlight[];
  readonly learnedLimit: QuickDeckLearnedLimit | null;
  readonly away: boolean;
  readonly resume: string | null;
  readonly entrance: QuickDeckEntrance;
}

export interface QuickDeckVote {
  gameId: string;
  choice: VoteChoice;
  reason?: VoteReason;
  reasonText?: string;
}

export type QuickDeckEvent =
  | { type: 'choose'; gameId: string; choice: VoteChoice }
  | { type: 'confirmReason'; gameId: string; reason: VoteReason; reasonText?: string }
  | { type: 'dismissReason' }
  | { type: 'gone'; gameId: string }
  | { type: 'limitReached'; roundKey: string; cap: number | null; usedBefore: number }
  | { type: 'open'; gameId: string }
  | { type: 'return' }
  | { type: 'shown' }
  | { type: 'dealt' }
  | { type: 'closed' };

export interface QuickDeckContext {
  roundKey: string;
  topId: string | null;
  wouldPlayUsed: number;
  voteLimit: number | null;
}

export interface QuickDeckStep {
  state: QuickDeckState;
  vote: QuickDeckVote | null;
  askReason: string | null;
  blocked: boolean;
  open: string | null;
}

export const initialQuickDeckState: QuickDeckState = {
  held: null,
  outgoing: [],
  learnedLimit: null,
  away: false,
  resume: null,
  entrance: 'waiting',
};

export function quickDeckBusy(state: QuickDeckState): boolean {
  return state.held !== null || state.outgoing.length > 0;
}

export function quickDeckIdle(state: QuickDeckState): boolean {
  return state.held === null && state.entrance !== 'dealing' && !state.away;
}

export function quickDeckFlying(state: QuickDeckState, gameId: string): boolean {
  return state.outgoing.some(flight => flight.gameId === gameId);
}

export function quickDeckOrderPin(state: QuickDeckState): string | null {
  return state.held ?? state.resume;
}

export function quickDeckLearnedLimit(state: QuickDeckState, roundKey: string): number | null {
  return state.learnedLimit?.roundKey === roundKey ? state.learnedLimit.limit : null;
}

export function quickDeckStateBlocked(
  state: QuickDeckState,
  context: Pick<QuickDeckContext, 'roundKey' | 'wouldPlayUsed' | 'voteLimit'>,
): boolean {
  return quickDeckWouldPlayBlocked(context.wouldPlayUsed, context.voteLimit, quickDeckLearnedLimit(state, context.roundKey));
}

const still = (state: QuickDeckState): QuickDeckStep => ({ state, vote: null, askReason: null, blocked: false, open: null });

function sendOff(state: QuickDeckState, flight: QuickDeckFlight): QuickDeckState {
  return { ...state, held: null, outgoing: [...state.outgoing, flight] };
}

export function quickDeckStep(state: QuickDeckState, event: QuickDeckEvent, context: QuickDeckContext): QuickDeckStep {
  switch (event.type) {
    case 'choose': {
      const decision = quickDeckDecision({
        choice: event.choice,
        gameId: event.gameId,
        topId: context.topId,
        idle: quickDeckIdle(state) && !quickDeckFlying(state, event.gameId),
        wouldPlayBlocked: quickDeckStateBlocked(state, context),
      });
      if (decision === 'ignore') return still(state);
      if (decision === 'hold') return { ...still({ ...state, held: event.gameId }), askReason: event.gameId };
      if (decision === 'refuse') return { ...still(state), blocked: true };
      return {
        ...still(sendOff(state, { gameId: event.gameId, choice: event.choice })),
        vote: { gameId: event.gameId, choice: event.choice },
      };
    }
    case 'confirmReason': {
      if (state.held !== event.gameId || quickDeckFlying(state, event.gameId)) return still(state);
      const vote: QuickDeckVote = { gameId: event.gameId, choice: 'would_not_play', reason: event.reason };
      if (event.reasonText) vote.reasonText = event.reasonText;
      return { ...still(sendOff(state, { gameId: event.gameId, choice: 'would_not_play' })), vote };
    }
    case 'dismissReason':
      return state.held === null ? still(state) : still({ ...state, held: null });
    case 'gone':
      return quickDeckFlying(state, event.gameId)
        ? still({ ...state, outgoing: state.outgoing.filter(flight => flight.gameId !== event.gameId) })
        : still(state);
    case 'limitReached': {
      const limit = learnedVoteLimit(event.cap, event.usedBefore);
      const known = state.learnedLimit;
      if (known?.roundKey === event.roundKey && known.limit === limit) return still(state);
      return still({ ...state, learnedLimit: { roundKey: event.roundKey, limit } });
    }
    case 'open':
      if (!quickDeckIdle(state) || event.gameId !== context.topId) return still(state);
      return { ...still({ ...state, away: true, resume: event.gameId }), open: event.gameId };
    case 'return':
      return state.away ? still({ ...state, away: false }) : still(state);
    case 'shown':
      return state.entrance === 'waiting' ? still({ ...state, entrance: 'dealing' }) : still(state);
    case 'dealt':
      return state.entrance === 'dealing' ? still({ ...state, entrance: 'dealt' }) : still(state);
    case 'closed': {
      const fresh = { ...initialQuickDeckState, learnedLimit: state.learnedLimit };
      const same = state.entrance === 'waiting' && !quickDeckBusy(state) && !state.away && state.resume === null;
      return still(same ? state : fresh);
    }
  }
}

export interface QuickVotingStore {
  read(key: string): string | null;
  write(key: string, value: string): void;
}

export const QUICK_DECK_ROUND_KEEP = 200;

export function quickDeckRoundKey(clubId: string | null, voteMonth: string): string {
  return `quick-deck-dismissed:${clubId}:${voteMonth}`;
}

export function quickDeckRoundStorageKey(roundKey: string): string {
  return `quick-deck-round:${roundKey}`;
}

export function quickDeckOpenedKey(clubId: string, voteMonth: string): string {
  return `quick-deck-opened:${clubId}:${voteMonth}`;
}

function safeRead(store: QuickVotingStore, key: string): string | null {
  try {
    return store.read(key);
  } catch {
    return null;
  }
}

function safeWrite(store: QuickVotingStore, key: string, value: string): boolean {
  try {
    store.write(key, value);
    return true;
  } catch {
    return false;
  }
}

export function parseQuickDeckRoundIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function restoreQuickVotingRound(store: QuickVotingStore, key: string): QuickVotingRound {
  return { key, reviewed: new Set(parseQuickDeckRoundIds(safeRead(store, quickDeckRoundStorageKey(key)))) };
}

export function saveQuickVotingRound(store: QuickVotingStore, round: QuickVotingRound): void {
  safeWrite(store, quickDeckRoundStorageKey(round.key), JSON.stringify(Array.from(round.reviewed).slice(-QUICK_DECK_ROUND_KEEP)));
}

export function readQuickVotingClosedAt(store: QuickVotingStore, userId: string, clubId: string): number | null {
  return parseQuickVotingClosedAt(safeRead(store, quickVotingClosedKey(userId, clubId)));
}

export function recordQuickVotingClosed(store: QuickVotingStore, userId: string, clubId: string, at: number): void {
  safeWrite(store, quickVotingClosedKey(userId, clubId), String(at));
}

export function claimQuickDeckOpened(store: QuickVotingStore, clubId: string, voteMonth: string): boolean {
  const key = quickDeckOpenedKey(clubId, voteMonth);
  try {
    const already = store.read(key) === 'true';
    store.write(key, 'true');
    return !already;
  } catch {
    return true;
  }
}

export const QUICK_DECK_PRELOAD = {
  ahead: 6,
  artWaitMs: 4000,
  preparedForMs: 3000,
  staleAfterHiddenMs: 60_000,
  fontWeights: [400, 600, 700, 850, 900],
} as const;

export function quickDeckPreloadCards<T>(cards: readonly T[]): T[] {
  return cards.slice(0, QUICK_DECK_PRELOAD.ahead);
}

export function quickDeckEntranceArt<T>(live: readonly T[]): T[] {
  return live.slice(0, Math.max(1, quickDeckEntranceCards(live.length)));
}

export function quickDeckArtReady<T>(live: readonly T[], ratioKnown: (item: T) => boolean): boolean {
  return quickDeckEntranceArt(live).every(ratioKnown);
}

export interface QuickDeckPreparation {
  readonly key: string;
  readonly at: number;
}

export function quickDeckPreparationFresh(preparation: QuickDeckPreparation | null, key: string, now: number): boolean {
  return preparation !== null && preparation.key === key && now - preparation.at < QUICK_DECK_PRELOAD.preparedForMs;
}

export function quickDeckStaleAfterHidden(hiddenAt: number, now: number): boolean {
  return hiddenAt > 0 && now - hiddenAt > QUICK_DECK_PRELOAD.staleAfterHiddenMs;
}

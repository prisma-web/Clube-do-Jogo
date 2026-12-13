import assert from 'node:assert/strict';
import test from 'node:test';
import { answerInRound, QUICK_VOTING_REST_MS, quickVotingOpensOnArrival, quickVotingRound } from './quick-voting';
import {
  claimQuickDeckOpened,
  initialQuickDeckState,
  learnedVoteLimit,
  parseQuickDeckRoundIds,
  QUICK_DECK_PRELOAD,
  QUICK_DECK_ROUND_KEEP,
  quickDeckArtReady,
  quickDeckBusy,
  quickDeckCardRotation,
  quickDeckDecision,
  quickDeckDirection,
  quickDeckEntranceArt,
  quickDeckFlightTarget,
  quickDeckOrderPin,
  quickDeckPreloadCards,
  quickDeckPreparationFresh,
  quickDeckRoundKey,
  quickDeckStaleAfterHidden,
  quickDeckStateBlocked,
  quickDeckStep,
  quickDeckThrow,
  QUICK_DECK_THROW,
  quickDeckWouldPlayBlocked,
  quickDeckWouldPlayLimit,
  readQuickVotingClosedAt,
  recordQuickVotingClosed,
  restoreQuickVotingRound,
  saveQuickVotingRound,
  type QuickDeckEvent,
  type QuickDeckState,
  type QuickVotingStore,
} from './quick-voting-deck';

type Move = [QuickDeckEvent, string | null, number?, number?, string?];

const ROUND = quickDeckRoundKey('club', '2027-01');

function run(moves: Move[], start: QuickDeckState = initialQuickDeckState) {
  let state = start;
  const votes: unknown[] = [];
  const asked: string[] = [];
  const opened: string[] = [];
  let blocked = 0;
  for (const [event, topId, wouldPlayUsed = 0, voteLimit = null, roundKey = ROUND] of moves) {
    const step = quickDeckStep(state, event, { roundKey, topId, wouldPlayUsed, voteLimit });
    state = step.state;
    if (step.vote) votes.push(step.vote);
    if (step.askReason) asked.push(step.askReason);
    if (step.open) opened.push(step.open);
    if (step.blocked) blocked++;
  }
  return { state, votes, asked, opened, blocked };
}

function memoryStore(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  const store: QuickVotingStore = {
    read: key => data.get(key) ?? null,
    write: (key, value) => void data.set(key, value),
  };
  return { store, data };
}

const brokenStore: QuickVotingStore = {
  read: () => {
    throw new Error('SecurityError');
  },
  write: () => {
    throw new Error('QuotaExceededError');
  },
};

test('the known limit and the limit learned from a server refusal combine by taking the smaller', () => {
  assert.equal(quickDeckWouldPlayLimit(null, null), null);
  assert.equal(quickDeckWouldPlayLimit(3, null), 3);
  assert.equal(quickDeckWouldPlayLimit(null, 2), 2);
  assert.equal(quickDeckWouldPlayLimit(3, 2), 2);
  assert.equal(quickDeckWouldPlayLimit(2, 5), 2);
  assert.equal(quickDeckWouldPlayBlocked(2, 3, null), false);
  assert.equal(quickDeckWouldPlayBlocked(3, 3, null), true);
  assert.equal(quickDeckWouldPlayBlocked(2, 3, 2), true);
  assert.equal(quickDeckWouldPlayBlocked(99, null, null), false);
});

test('a refusal without a cap learns the votes already used, never less than one', () => {
  assert.equal(learnedVoteLimit(4, 1), 4);
  assert.equal(learnedVoteLimit(null, 3), 3);
  assert.equal(learnedVoteLimit(null, 0), 1);
});

test('a choice decides hold, refuse, vote or ignore', () => {
  const base = { gameId: 'a', topId: 'a', idle: true, wouldPlayBlocked: false };
  assert.equal(quickDeckDecision({ ...base, choice: 'would_not_play' }), 'hold');
  assert.equal(quickDeckDecision({ ...base, choice: 'would_play' }), 'vote');
  assert.equal(quickDeckDecision({ ...base, choice: 'neutral', wouldPlayBlocked: true }), 'vote');
  assert.equal(quickDeckDecision({ ...base, choice: 'would_not_play', wouldPlayBlocked: true }), 'hold');
  assert.equal(quickDeckDecision({ ...base, choice: 'would_play', wouldPlayBlocked: true }), 'refuse');
  assert.equal(quickDeckDecision({ ...base, choice: 'would_play', topId: 'b' }), 'ignore');
  assert.equal(quickDeckDecision({ ...base, choice: 'would_play', topId: null }), 'ignore');
  assert.equal(quickDeckDecision({ ...base, choice: 'would_play', idle: false }), 'ignore');
});

test('Não holds the card and asks for the reason without voting', () => {
  const { state, votes, asked } = run([[{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a']]);
  assert.equal(state.held, 'a');
  assert.deepEqual(asked, ['a']);
  assert.deepEqual(votes, []);
  assert.equal(quickDeckOrderPin(state), 'a');
});

test('confirming the reason votes would_not_play with the reason and sends the card off', () => {
  const { state, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'confirmReason', gameId: 'a', reason: 'other', reasonText: 'Não curto o gênero' }, 'a'],
  ]);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'would_not_play', reason: 'other', reasonText: 'Não curto o gênero' }]);
  assert.deepEqual(state, { ...initialQuickDeckState, outgoing: [{ gameId: 'a', choice: 'would_not_play' }] });
});

test('undoing the reason sheet saves nothing and frees the card', () => {
  const { state, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'dismissReason' }, 'a'],
  ]);
  assert.deepEqual(votes, []);
  assert.equal(quickDeckBusy(state), false);
});

test('a second confirm, or a second choice on the card that is flying away, does not vote again', () => {
  const { votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'confirmReason', gameId: 'a', reason: 'too_long' }, 'a'],
    [{ type: 'confirmReason', gameId: 'a', reason: 'too_long' }, 'b'],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
  ]);
  assert.equal(votes.length, 1);
});

test('the next card can be voted while the previous one is still flying, like on the web', () => {
  const { state, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a'],
    [{ type: 'choose', gameId: 'b', choice: 'would_play' }, 'b'],
    [{ type: 'choose', gameId: 'c', choice: 'would_not_play' }, 'c'],
  ]);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'neutral' }, { gameId: 'b', choice: 'would_play' }]);
  assert.equal(state.held, 'c');
  assert.deepEqual(state.outgoing.map(flight => flight.gameId), ['a', 'b']);
  const landed = run([[{ type: 'gone', gameId: 'a' }, 'c']], state).state;
  assert.deepEqual(landed.outgoing.map(flight => flight.gameId), ['b']);
});

test('after the card is gone the next card can be voted', () => {
  const { state, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a'],
    [{ type: 'gone', gameId: 'a' }, 'b'],
    [{ type: 'choose', gameId: 'b', choice: 'would_play' }, 'b'],
  ]);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'neutral' }, { gameId: 'b', choice: 'would_play' }]);
  assert.deepEqual(state.outgoing, [{ gameId: 'b', choice: 'would_play' }]);
});

test('the known club limit blocks Jogaria before any server refusal', () => {
  const { votes, blocked } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 3, 3],
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a', 3, 3],
  ]);
  assert.equal(blocked, 1);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'neutral' }]);
});

test('a server refusal teaches the deck a lower limit than the one it knew', () => {
  const { state, blocked, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 2, 5],
    [{ type: 'limitReached', roundKey: ROUND, cap: 2, usedBefore: 2 }, 'a', 2, 5],
    [{ type: 'gone', gameId: 'a' }, 'b', 2, 5],
    [{ type: 'choose', gameId: 'b', choice: 'would_play' }, 'b', 2, 5],
  ]);
  assert.deepEqual(state.learnedLimit, { roundKey: ROUND, limit: 2 });
  assert.equal(blocked, 1);
  assert.equal(votes.length, 1);
  assert.equal(quickDeckStateBlocked(state, { roundKey: ROUND, wouldPlayUsed: 1, voteLimit: 5 }), false);
});

test('a refusal without a cap still stops Jogaria at the votes already used, at least one', () => {
  const used = run([[{ type: 'limitReached', roundKey: ROUND, cap: null, usedBefore: 3 }, 'a', 3, null]]).state;
  assert.deepEqual(used.learnedLimit, { roundKey: ROUND, limit: 3 });
  assert.equal(quickDeckStateBlocked(used, { roundKey: ROUND, wouldPlayUsed: 3, voteLimit: null }), true);
  const none = run([[{ type: 'limitReached', roundKey: ROUND, cap: null, usedBefore: 0 }, 'a', 0, null]]).state;
  assert.deepEqual(none.learnedLimit, { roundKey: ROUND, limit: 1 });
  const { blocked } = run([[{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 3, null]], used);
  assert.equal(blocked, 1);
});

test('a limit learned in one club and month does not block another', () => {
  const other = quickDeckRoundKey('other-club', '2027-01');
  const nextMonth = quickDeckRoundKey('club', '2027-02');
  const learned = run([[{ type: 'limitReached', roundKey: ROUND, cap: 1, usedBefore: 1 }, 'a', 1, null]]).state;
  assert.equal(quickDeckStateBlocked(learned, { roundKey: ROUND, wouldPlayUsed: 1, voteLimit: null }), true);
  assert.equal(quickDeckStateBlocked(learned, { roundKey: other, wouldPlayUsed: 1, voteLimit: null }), false);
  assert.equal(quickDeckStateBlocked(learned, { roundKey: nextMonth, wouldPlayUsed: 1, voteLimit: null }), false);
  const { votes } = run([[{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 1, null, other]], learned);
  assert.equal(votes.length, 1);
});

test('a learned limit above the known one keeps the known one', () => {
  const learned = quickDeckStep(initialQuickDeckState, { type: 'limitReached', roundKey: ROUND, cap: 6, usedBefore: 6 }, { roundKey: ROUND, topId: 'a', wouldPlayUsed: 6, voteLimit: 3 }).state;
  assert.equal(quickDeckStateBlocked(learned, { roundKey: ROUND, wouldPlayUsed: 3, voteLimit: 3 }), true);
  assert.equal(quickDeckStateBlocked(learned, { roundKey: ROUND, wouldPlayUsed: 2, voteLimit: 3 }), false);
});

test('learning the same limit again leaves the state as it was', () => {
  const context = { roundKey: ROUND, topId: 'a', wouldPlayUsed: 3, voteLimit: null };
  const learned = quickDeckStep(initialQuickDeckState, { type: 'limitReached', roundKey: ROUND, cap: 3, usedBefore: 3 }, context).state;
  assert.equal(quickDeckStep(learned, { type: 'limitReached', roundKey: ROUND, cap: 3, usedBefore: 3 }, context).state, learned);
});

test('a gesture released on a card that is no longer on top is ignored', () => {
  const { state, votes, asked } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'b'],
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'b'],
  ]);
  assert.deepEqual(votes, []);
  assert.deepEqual(asked, []);
  assert.equal(quickDeckBusy(state), false);
});

test('tapping the top card opens the game; while away votes are ignored; returning brings the card back', () => {
  const { state, opened, votes } = run([
    [{ type: 'open', gameId: 'b' }, 'b'],
    [{ type: 'choose', gameId: 'b', choice: 'neutral' }, 'b'],
    [{ type: 'return' }, 'b'],
  ]);
  assert.deepEqual(opened, ['b']);
  assert.deepEqual(votes, []);
  assert.equal(state.away, false);
  assert.equal(quickDeckOrderPin(state), 'b');
});

test('nothing is voted or opened while the deal animation runs', () => {
  const { state, votes, opened } = run([
    [{ type: 'shown' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
    [{ type: 'open', gameId: 'a' }, 'a'],
  ]);
  assert.equal(state.entrance, 'dealing');
  assert.deepEqual(votes, []);
  assert.deepEqual(opened, []);
  const dealt = run([[{ type: 'dealt' }, 'a'], [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a']], state);
  assert.equal(dealt.state.entrance, 'dealt');
  assert.equal(dealt.votes.length, 1);
});

test('closing resets the entrance so the next opening deals again', () => {
  const { state } = run([[{ type: 'shown' }, 'a'], [{ type: 'dealt' }, 'a'], [{ type: 'closed' }, null]]);
  assert.equal(state.entrance, 'waiting');
  const busy = run([
    [{ type: 'limitReached', roundKey: ROUND, cap: 2, usedBefore: 2 }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a'],
    [{ type: 'choose', gameId: 'b', choice: 'would_not_play' }, 'b'],
    [{ type: 'closed' }, null],
  ]).state;
  assert.deepEqual(busy, { ...initialQuickDeckState, learnedLimit: { roundKey: ROUND, limit: 2 } });
  assert.equal(run([[{ type: 'closed' }, null]]).state, initialQuickDeckState);
  assert.equal(run([[{ type: 'dealt' }, null]]).state, initialQuickDeckState);
});

test('each choice flies its own way', () => {
  assert.equal(quickDeckDirection('would_play'), 'right');
  assert.equal(quickDeckDirection('would_not_play'), 'left');
  assert.equal(quickDeckDirection('neutral'), 'down');
});

test('flights leave the screen past its edge on an arc, or straight down', () => {
  const viewport = { width: 390, height: 844 };
  assert.deepEqual(quickDeckFlightTarget('right', { x: 40, y: 10 }, viewport), { x: 615, y: 10 + (615 * 615) / 1440 / 3 });
  assert.deepEqual(quickDeckFlightTarget('left', { x: -40, y: 0 }, viewport), { x: -615, y: (615 * 615) / 1440 / 3 });
  assert.deepEqual(quickDeckFlightTarget('down', { x: 20, y: 30 }, viewport), { x: 28, y: 844 });
  assert.equal(quickDeckCardRotation(0), 0);
  assert.ok(Math.abs(quickDeckCardRotation(720 * Math.PI / 180) - 1) < 1e-9);
});

test('the round persists through the storage adapter, keeping the last answers only', () => {
  const { store, data } = memoryStore();
  const key = quickDeckRoundKey('club-1', '2027-01');
  assert.equal(key, 'quick-deck-dismissed:club-1:2027-01');
  let round = quickVotingRound(key);
  for (let index = 0; index < QUICK_DECK_ROUND_KEEP + 5; index++) round = answerInRound(round, `game-${index}`);
  saveQuickVotingRound(store, round);
  const stored = parseQuickDeckRoundIds(data.get(`quick-deck-round:${key}`) ?? null);
  assert.equal(stored.length, QUICK_DECK_ROUND_KEEP);
  assert.equal(stored[0], 'game-5');
  const restored = restoreQuickVotingRound(store, key);
  assert.equal(restored.key, key);
  assert.equal(restored.reviewed.size, QUICK_DECK_ROUND_KEEP);
  assert.ok(restored.reviewed.has(`game-${QUICK_DECK_ROUND_KEEP + 4}`));
  assert.equal(quickDeckRoundKey(null, '2027-01'), 'quick-deck-dismissed:null:2027-01');
});

test('a damaged or unavailable store restores an empty round and never throws', () => {
  const key = 'quick-deck-dismissed:club-1:2027-01';
  const { store } = memoryStore({ [`quick-deck-round:${key}`]: '{"not":"a list"' });
  assert.equal(restoreQuickVotingRound(store, key).reviewed.size, 0);
  assert.deepEqual(parseQuickDeckRoundIds('["a", 3, null, "b"]'), ['a', 'b']);
  assert.deepEqual(parseQuickDeckRoundIds('{}'), []);
  assert.equal(restoreQuickVotingRound(brokenStore, key).reviewed.size, 0);
  assert.doesNotThrow(() => saveQuickVotingRound(brokenStore, quickVotingRound(key)));
});

test('the rest period: closing records the time and the deck stays shut on arrival for six hours', () => {
  const { store, data } = memoryStore();
  const closedAt = Date.UTC(2026, 11, 10, 12);
  recordQuickVotingClosed(store, 'user-1', 'club-1', closedAt);
  assert.equal(data.get('clube-do-jogo:quick-voting-closed:user-1:club-1'), String(closedAt));
  const read = readQuickVotingClosedAt(store, 'user-1', 'club-1');
  assert.equal(read, closedAt);
  assert.equal(quickVotingOpensOnArrival(4, read, closedAt + QUICK_VOTING_REST_MS - 1), false);
  assert.equal(quickVotingOpensOnArrival(4, read, closedAt + QUICK_VOTING_REST_MS), true);
  assert.equal(quickVotingOpensOnArrival(0, null, closedAt), false);
  assert.equal(readQuickVotingClosedAt(store, 'user-1', 'club-2'), null);
  assert.equal(readQuickVotingClosedAt(brokenStore, 'user-1', 'club-1'), null);
  assert.doesNotThrow(() => recordQuickVotingClosed(brokenStore, 'user-1', 'club-1', closedAt));
});

test('the "opened" push is claimed once per club and vote month; a broken store still sends it', () => {
  const { store } = memoryStore();
  assert.equal(claimQuickDeckOpened(store, 'club-1', '2027-01'), true);
  assert.equal(claimQuickDeckOpened(store, 'club-1', '2027-01'), false);
  assert.equal(claimQuickDeckOpened(store, 'club-1', '2027-02'), true);
  assert.equal(claimQuickDeckOpened(brokenStore, 'club-1', '2027-01'), true);
});

test('preload: the next six covers are measured, and the deal waits for the cards it deals', () => {
  const cards = Array.from({ length: 9 }, (_, index) => `game-${index}`);
  assert.deepEqual(quickDeckPreloadCards(cards), cards.slice(0, QUICK_DECK_PRELOAD.ahead));
  assert.deepEqual(quickDeckEntranceArt(cards), cards.slice(0, 6));
  assert.deepEqual(quickDeckEntranceArt(['only']), ['only']);
  assert.deepEqual(quickDeckEntranceArt([]), []);
  const known = new Set(cards.slice(0, 6));
  assert.equal(quickDeckArtReady(cards, card => known.has(card)), true);
  assert.equal(quickDeckArtReady(cards.slice(0, 7).reverse(), card => known.has(card)), false);
  assert.equal(quickDeckArtReady([], () => false), true);
});

test('preload: a preparation is reused for three seconds; a long-hidden page refreshes the ranking', () => {
  const at = 1_000_000;
  assert.equal(quickDeckPreparationFresh({ key: 'k', at }, 'k', at + QUICK_DECK_PRELOAD.preparedForMs - 1), true);
  assert.equal(quickDeckPreparationFresh({ key: 'k', at }, 'k', at + QUICK_DECK_PRELOAD.preparedForMs), false);
  assert.equal(quickDeckPreparationFresh({ key: 'k', at }, 'other', at), false);
  assert.equal(quickDeckPreparationFresh(null, 'k', at), false);
  assert.equal(quickDeckStaleAfterHidden(0, at), false);
  assert.equal(quickDeckStaleAfterHidden(at, at + QUICK_DECK_PRELOAD.staleAfterHiddenMs), false);
  assert.equal(quickDeckStaleAfterHidden(at, at + QUICK_DECK_PRELOAD.staleAfterHiddenMs + 1), true);
});

const slope = (ease: readonly [number, number, number, number]) => ease[1] / ease[0];

test('a thrown card starts at the release velocity and lands where the flight ends', () => {
  const viewport = { width: 390, height: 844 };
  const from = { x: 120, y: 10 };
  const thrown = quickDeckThrow('right', from, { x: 2000, y: 0 }, viewport);
  const target = quickDeckFlightTarget('right', from, viewport);
  assert.deepEqual([thrown.x, thrown.y], [target.x, target.y]);
  assert.equal(Math.round((slope(thrown.easeX) * (target.x - from.x) * 1000) / thrown.duration), 2000);
});

test('a slow release still leaves at a minimum speed and never takes longer than the flight', () => {
  const viewport = { width: 390, height: 844 };
  const thrown = quickDeckThrow('down', { x: 0, y: 140 }, { x: 0, y: 0 }, viewport);
  assert.equal(thrown.duration, QUICK_DECK_THROW.maxDuration);
  assert.ok(slope(thrown.easeY) > 0);
});

test('a hard flick keeps the card on screen long enough to be seen and never overshoots its target', () => {
  const viewport = { width: 390, height: 844 };
  const thrown = quickDeckThrow('right', { x: 200, y: 0 }, { x: 20000, y: -4000 }, viewport);
  assert.equal(thrown.duration, QUICK_DECK_THROW.minDuration);
  for (const ease of [thrown.easeX, thrown.easeY]) assert.ok(slope(ease) >= 0 && slope(ease) <= 2);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deckBusy, deckDealing, deckOrderPin, deckStep, deckWouldPlayBlocked, initialDeckState, type DeckEvent, type DeckState } from '../../apps/mobile/src/features/voting/deck-machine';

function run(events: Array<[DeckEvent, string | null, number?]>, start: DeckState = initialDeckState) {
  let state = start;
  const votes: unknown[] = [];
  const asked: string[] = [];
  const opened: string[] = [];
  let blocked = 0;
  for (const [event, top, used] of events) {
    const step = deckStep(state, event, top, used);
    state = step.state;
    if (step.vote) votes.push(step.vote);
    if (step.askReason) asked.push(step.askReason);
    if (step.open) opened.push(step.open);
    if (step.blocked) blocked++;
  }
  return { state, votes, asked, opened, blocked };
}

test('Não holds the card and asks for the reason without voting', () => {
  const { state, votes, asked } = run([[{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a']]);
  assert.equal(state.held, 'a');
  assert.deepEqual(asked, ['a']);
  assert.deepEqual(votes, []);
});

test('confirming the reason votes would_not_play with the reason and sends the card off', () => {
  const { state, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'confirmReason', gameId: 'a', reason: 'other', reasonText: 'Não curto o gênero' }, 'a'],
  ]);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'would_not_play', reason: 'other', reasonText: 'Não curto o gênero' }]);
  assert.deepEqual(state, { ...initialDeckState, outgoing: { gameId: 'a', choice: 'would_not_play' } });
});

test('dismissing the reason saves nothing and frees the card', () => {
  const { state, votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'dismissReason' }, 'a'],
  ]);
  assert.deepEqual(votes, []);
  assert.equal(deckBusy(state), false);
});

test('a second confirm, or a choice while the card flies, does not vote again', () => {
  const { votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'confirmReason', gameId: 'a', reason: 'too_long' }, 'a'],
    [{ type: 'confirmReason', gameId: 'a', reason: 'too_long' }, 'b'],
    [{ type: 'choose', gameId: 'b', choice: 'would_play' }, 'b'],
  ]);
  assert.equal(votes.length, 1);
});

test('after the card is gone the next card can be voted', () => {
  const { votes } = run([
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a'],
    [{ type: 'gone', gameId: 'a' }, 'b'],
    [{ type: 'choose', gameId: 'b', choice: 'would_play' }, 'b'],
  ]);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'neutral' }, { gameId: 'b', choice: 'would_play' }]);
});

test('a gesture released on a card that is no longer on top is ignored', () => {
  const { state, votes, asked } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'b'],
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'b'],
  ]);
  assert.deepEqual(votes, []);
  assert.deepEqual(asked, []);
  assert.equal(deckBusy(state), false);
});

test('after the vote limit error Jogaria is blocked while the slots are used, the other choices still vote', () => {
  const { state, votes, blocked } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 2],
    [{ type: 'failed', limit: 3 }, 'a', 3],
    [{ type: 'gone', gameId: 'a' }, 'a', 3],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 3],
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a', 3],
  ]);
  assert.equal(state.wouldPlayLimit, 3);
  assert.equal(blocked, 1);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'would_play' }, { gameId: 'a', choice: 'neutral' }]);
});

test('Jogaria comes back once the ranking or the ledger shows a free slot again', () => {
  const limited = deckStep(initialDeckState, { type: 'failed', limit: 3 }, 'a', 3).state;
  assert.equal(deckWouldPlayBlocked(limited, 3), true);
  assert.equal(deckWouldPlayBlocked(limited, 2), false);
  const { votes, blocked } = run([[{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a', 2]], limited);
  assert.equal(blocked, 0);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'would_play' }]);
});

test('another failure does not block Jogaria', () => {
  const state = deckStep(initialDeckState, { type: 'failed', limit: null }, 'a', 10).state;
  assert.equal(state, initialDeckState);
  assert.equal(deckWouldPlayBlocked(state, 10), false);
});

test('tapping the top card opens the game and returning brings the same card back', () => {
  const { state, opened } = run([
    [{ type: 'open', gameId: 'b' }, 'b'],
    [{ type: 'choose', gameId: 'b', choice: 'neutral' }, 'b'],
    [{ type: 'return' }, 'b'],
  ]);
  assert.deepEqual(opened, ['b']);
  assert.equal(state.away, false);
  assert.equal(deckOrderPin(state), 'b');
});

test('while the game screen is open the deck ignores votes', () => {
  const { state, votes } = run([
    [{ type: 'open', gameId: 'a' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
  ]);
  assert.equal(state.away, true);
  assert.deepEqual(votes, []);
});

test('a tap on a card that is not on top, or while a card is busy, opens nothing', () => {
  const { opened } = run([
    [{ type: 'open', gameId: 'b' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'open', gameId: 'a' }, 'a'],
  ]);
  assert.deepEqual(opened, []);
});

test('returning without having left changes nothing', () => {
  assert.equal(deckStep(initialDeckState, { type: 'return' }, 'a').state, initialDeckState);
});

test('showing the deck starts the opening once and blocks votes and the game page until it is dealt', () => {
  const { state, votes, asked, opened } = run([
    [{ type: 'shown' }, 'a'],
    [{ type: 'shown' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_not_play' }, 'a'],
    [{ type: 'open', gameId: 'a' }, 'a'],
  ]);
  assert.equal(state.entrance, 'dealing');
  assert.equal(deckDealing(state), true);
  assert.deepEqual(votes, []);
  assert.deepEqual(asked, []);
  assert.deepEqual(opened, []);
  assert.equal(state.held, null);
});

test('after the opening is dealt, or skipped, the top card takes votes', () => {
  const { state, votes } = run([
    [{ type: 'shown' }, 'a'],
    [{ type: 'dealt' }, 'a'],
    [{ type: 'dealt' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
  ]);
  assert.equal(state.entrance, 'dealt');
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'would_play' }]);
});

test('a dealt signal before the deck is shown does not skip the next opening', () => {
  const { state } = run([
    [{ type: 'dealt' }, 'a'],
    [{ type: 'shown' }, 'a'],
  ]);
  assert.equal(state.entrance, 'dealing');
});

test('returning from the game page keeps the deck dealt and the same card on top', () => {
  const { state, opened } = run([
    [{ type: 'shown' }, 'a'],
    [{ type: 'dealt' }, 'a'],
    [{ type: 'open', gameId: 'a' }, 'a'],
    [{ type: 'return' }, 'a'],
    [{ type: 'shown' }, 'a'],
  ]);
  assert.deepEqual(opened, ['a']);
  assert.equal(state.entrance, 'dealt');
  assert.equal(deckOrderPin(state), 'a');
});

test('closing the deck replays the opening the next time it is shown', () => {
  const { state } = run([
    [{ type: 'shown' }, 'a'],
    [{ type: 'dealt' }, 'a'],
    [{ type: 'closed' }, 'a'],
  ]);
  assert.equal(state.entrance, 'waiting');
  assert.equal(deckStep(state, { type: 'shown' }, 'a').state.entrance, 'dealing');
  assert.equal(deckStep(initialDeckState, { type: 'closed' }, 'a').state, initialDeckState);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deckBusy, deckStep, initialDeckState, type DeckEvent, type DeckState } from '../../apps/mobile/src/features/voting/deck-machine';

function run(events: Array<[DeckEvent, string | null]>, start: DeckState = initialDeckState) {
  let state = start;
  const votes: unknown[] = [];
  const asked: string[] = [];
  let blocked = 0;
  for (const [event, top] of events) {
    const step = deckStep(state, event, top);
    state = step.state;
    if (step.vote) votes.push(step.vote);
    if (step.askReason) asked.push(step.askReason);
    if (step.blocked) blocked++;
  }
  return { state, votes, asked, blocked };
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
  assert.deepEqual(state, { held: null, outgoing: { gameId: 'a', choice: 'would_not_play' }, wouldPlayBlocked: false });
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

test('after the vote limit error Jogaria is blocked, the other choices still vote', () => {
  const { state, votes, blocked } = run([
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
    [{ type: 'failed', limitReached: true }, 'a'],
    [{ type: 'gone', gameId: 'a' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'would_play' }, 'a'],
    [{ type: 'choose', gameId: 'a', choice: 'neutral' }, 'a'],
  ]);
  assert.equal(state.wouldPlayBlocked, true);
  assert.equal(blocked, 1);
  assert.deepEqual(votes, [{ gameId: 'a', choice: 'would_play' }, { gameId: 'a', choice: 'neutral' }]);
});

test('another failure does not block Jogaria', () => {
  assert.equal(deckStep(initialDeckState, { type: 'failed', limitReached: false }, 'a').state.wouldPlayBlocked, false);
});

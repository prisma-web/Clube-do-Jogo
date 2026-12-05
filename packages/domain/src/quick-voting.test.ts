import assert from 'node:assert/strict';
import test from 'node:test';
import {
  answerQuickVotingGame,
  quickVotingCards,
  quickVotingPosition,
  quickVotingSession,
  quickVotingWouldPlayInFlight,
  recordServerVotes,
  restartQuickVoting,
  sessionForKey,
  undoQuickVotingAnswer,
} from './quick-voting';

const item = (id: string, votedByMe: boolean, addedAt: string, myChoice: 'would_play' | 'neutral' | 'would_not_play' | null = votedByMe ? 'neutral' : null) => ({ game: { id }, votedByMe, addedAt, myChoice });
const ids = (items: readonly { game: { id: string } }[]) => items.map(entry => entry.game.id);

const staleRanking = [item('a', false, '2026-12-03'), item('b', false, '2026-12-02'), item('c', false, '2026-12-01')];

test('a vote saved in the deck stays out when the deck is reopened before the ranking refreshes', () => {
  let session = quickVotingSession('club:2026-12');
  session = answerQuickVotingGame(session, 'a', { saved: true });
  assert.deepEqual(ids(quickVotingCards(session, staleRanking)), ['b', 'c']);

  session = restartQuickVoting(session, staleRanking);
  assert.deepEqual(ids(quickVotingCards(session, staleRanking)), ['b', 'c']);
  assert.deepEqual(quickVotingPosition(session, 2), { position: 1, total: 2 });
});

test('a reopened deck counts again from the first card and brings back games only skipped', () => {
  let session = quickVotingSession('club:2026-12');
  session = answerQuickVotingGame(session, 'a', { saved: true });
  session = answerQuickVotingGame(session, 'b', { saved: false });
  assert.deepEqual(quickVotingPosition(session, 1), { position: 3, total: 3 });
  assert.deepEqual(ids(quickVotingCards(session, staleRanking)), ['c']);

  session = restartQuickVoting(session, staleRanking);
  assert.deepEqual(ids(quickVotingCards(session, staleRanking)), ['b', 'c']);
  assert.deepEqual(quickVotingPosition(session, 2), { position: 1, total: 2 });
});

test('a failed save puts the card back, unless the vote limit was reached', () => {
  let session = answerQuickVotingGame(quickVotingSession('k'), 'a', { saved: true });
  assert.deepEqual(ids(quickVotingCards(undoQuickVotingAnswer(session, 'a'), staleRanking)), ['a', 'b', 'c']);

  session = undoQuickVotingAnswer(session, 'a', { keepReviewed: true });
  assert.deepEqual(ids(quickVotingCards(session, staleRanking)), ['b', 'c']);
  assert.deepEqual(ids(quickVotingCards(restartQuickVoting(session, staleRanking), staleRanking)), ['a', 'b', 'c']);
});

test('server votes are remembered until a restart reads them again', () => {
  const fresh = [item('a', true, '2026-12-03'), item('b', false, '2026-12-02'), item('c', false, '2026-12-01')];
  const session = recordServerVotes(quickVotingSession('k'), fresh);
  assert.equal(recordServerVotes(session, fresh), session);
  assert.deepEqual(ids(quickVotingCards(session, staleRanking)), ['b', 'c']);

  const unvotedOnPage = [item('a', false, '2026-12-03'), item('b', false, '2026-12-02'), item('c', false, '2026-12-01')];
  assert.deepEqual(ids(quickVotingCards(restartQuickVoting(session, unvotedOnPage), unvotedOnPage)), ['a', 'b', 'c']);
});

test('another club or ballot starts a clean session', () => {
  const session = answerQuickVotingGame(quickVotingSession('k1'), 'a', { saved: true });
  assert.equal(sessionForKey(session, 'k1'), session);
  assert.deepEqual(ids(quickVotingCards(sessionForKey(session, 'k2'), staleRanking)), ['a', 'b', 'c']);
});

test('a deck vote the server confirms and the member later removes on the ranking comes back on reopen', () => {
  let session = answerQuickVotingGame(quickVotingSession('k'), 'a', { saved: true, choice: 'neutral' });
  session = recordServerVotes(session, [item('a', true, '2026-12-03'), item('b', false, '2026-12-02')]);
  assert.equal(session.saved.has('a'), false);
  const removedOnPage = [item('a', false, '2026-12-03'), item('b', false, '2026-12-02')];
  assert.deepEqual(ids(quickVotingCards(restartQuickVoting(session, removedOnPage), removedOnPage)), ['a', 'b']);
});

test('the held card stays first while its reason is being chosen, even if a newer game arrives', () => {
  const session = quickVotingSession('k');
  const refreshed = [item('new', false, '2026-12-09'), ...staleRanking];
  assert.deepEqual(ids(quickVotingCards(session, refreshed)), ['new', 'a', 'b', 'c']);
  assert.deepEqual(ids(quickVotingCards(session, refreshed, { held: 'b' })), ['b', 'new', 'a', 'c']);
  assert.deepEqual(ids(quickVotingCards(session, refreshed, { held: 'gone' })), ['new', 'a', 'b', 'c']);
});

test('Jogaria votes saved in the deck count until the ranking confirms them, per ballot', () => {
  let session = answerQuickVotingGame(quickVotingSession('k'), 'a', { saved: true, choice: 'would_play' });
  session = answerQuickVotingGame(session, 'b', { saved: true, choice: 'neutral' });
  assert.equal(quickVotingWouldPlayInFlight(session), 1);
  assert.equal(quickVotingWouldPlayInFlight(recordServerVotes(session, staleRanking)), 1);
  assert.equal(quickVotingWouldPlayInFlight(recordServerVotes(session, [item('a', true, '2026-12-03', 'would_play')])), 0);
  assert.equal(quickVotingWouldPlayInFlight(undoQuickVotingAnswer(session, 'a')), 0);
  assert.equal(quickVotingWouldPlayInFlight(sessionForKey(session, 'other')), 0);
});

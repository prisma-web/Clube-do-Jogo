import assert from 'node:assert/strict';
import test from 'node:test';
import { answerInRound, quickVotingPosition, quickVotingRound, roundForKey, undoInRound } from './quick-voting';
import { createVoteLedgerStore, emptyVoteLedger, ledgerWouldPlayPending, quickDeckCards, voteFailed, voteSaved, voteStarted } from './vote-ledger';

const item = (id: string, votedByMe: boolean, addedAt: string, myChoice: 'would_play' | 'neutral' | 'would_not_play' | null = null) => ({
  game: { id },
  votedByMe,
  addedAt,
  myChoice,
});
const ids = (items: readonly { game: { id: string } }[]) => items.map(entry => entry.game.id);
const stale = [item('a', false, '2026-12-03'), item('b', false, '2026-12-02'), item('c', false, '2026-12-01')];

test('a vote saved in the deck stays out when the deck is reopened before the ranking refreshes', () => {
  const ledger = voteSaved(voteStarted(emptyVoteLedger, 'a'), 'a', 'would_not_play');
  let round = answerInRound(quickVotingRound('club:2026-12'), 'a');
  assert.deepEqual(ids(quickDeckCards(stale, ledger, { reviewed: round.reviewed })), ['b', 'c']);
  round = quickVotingRound(round.key);
  assert.deepEqual(ids(quickDeckCards(stale, ledger, { reviewed: round.reviewed })), ['b', 'c']);
  assert.deepEqual(quickVotingPosition(round, 2), { position: 1, total: 2 });
});

test('a deck vote removed later on the ranking page comes back in the deck', () => {
  let ledger = voteSaved(voteStarted(emptyVoteLedger, 'a'), 'a', 'neutral');
  ledger = voteSaved(voteStarted(ledger, 'a'), 'a', null);
  assert.deepEqual(ids(quickDeckCards(stale, ledger)), ['a', 'b', 'c']);
});

test('the round counts answers and forgets them on another ballot', () => {
  let round = answerInRound(answerInRound(quickVotingRound('k'), 'a'), 'b');
  assert.deepEqual(quickVotingPosition(round, 1), { position: 3, total: 3 });
  round = undoInRound(round, 'b');
  assert.deepEqual([...round.reviewed], ['a']);
  assert.equal(roundForKey(round, 'k'), round);
  assert.equal(roundForKey(round, 'other').reviewed.size, 0);
});

test('Jogaria saved in the deck counts against the limit until the ranking confirms it', () => {
  const ledger = voteSaved(voteStarted(emptyVoteLedger, 'a'), 'a', 'would_play');
  assert.equal(ledgerWouldPlayPending(ledger, stale), 1);
  assert.equal(ledgerWouldPlayPending(ledger, [item('a', true, '2026-12-03', 'would_play')]), 0);
  assert.equal(ledgerWouldPlayPending(voteFailed(voteStarted(emptyVoteLedger, 'b'), 'b'), stale), 0);
  assert.equal(ledgerWouldPlayPending(voteSaved(ledger, 'a', null), stale), 0);
});

test('the ledger store keeps one ledger per ballot and notifies only on change', () => {
  const store = createVoteLedgerStore();
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.update('club-1:2027-01', ledger => voteStarted(ledger, 'a'));
  store.update('club-1:2027-01', ledger => ledger);
  assert.equal(calls, 1);
  assert.equal(store.get('club-2:2027-01'), emptyVoteLedger);
  assert.equal(store.get('club-1:2027-01').size, 1);
  stop();
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RankingItem } from './types';
import {
  createVoteLedgerStore,
  emptyVoteLedger,
  quickDeckCards,
  trackVote,
  voteBallot,
  voteFailed,
  voteLedgerCovered,
  voteLedgerExcludes,
  voteSaved,
  voteStarted,
  wouldPlayUsed,
  type VoteLedger,
} from './vote-ledger';

function item(id: string, addedAt: string, votedByMe = false): Pick<RankingItem, 'votedByMe' | 'addedAt' | 'game'> {
  return { votedByMe, addedAt, game: { id, title: id } as RankingItem['game'] };
}

const stale = [item('a', '2026-12-03'), item('b', '2026-12-02'), item('c', '2026-12-01')];
const ids = (ledger: VoteLedger, options?: Parameters<typeof quickDeckCards>[2]) => quickDeckCards(stale, ledger, options).map(card => card.game.id);

test('a saved vote stays out of the deck even when a stale ranking still lists the game as unvoted', () => {
  const saving = voteStarted(emptyVoteLedger, 'a', 'neutral');
  assert.deepEqual(ids(saving), ['b', 'c']);
  assert.deepEqual(ids(voteSaved(saving, 'a', 'would_play')), ['b', 'c']);
});

test('a failed save puts the card back', () => {
  const failed = voteFailed(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a');
  assert.equal(failed.size, 0);
  assert.deepEqual(ids(failed), ['a', 'b', 'c']);
});

test('two overlapping saves that both fail, first failing first, leave nothing behind', () => {
  let ledger = voteStarted(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a', 'neutral');
  ledger = voteFailed(ledger, 'a');
  assert.ok(voteLedgerExcludes(ledger, 'a'), 'the second save is still in flight');
  ledger = voteFailed(ledger, 'a');
  assert.equal(ledger.size, 0);
  assert.deepEqual(ids(ledger), ['a', 'b', 'c']);
});

test('two overlapping saves that both fail, second failing first, leave nothing behind', () => {
  let ledger = voteStarted(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a', 'neutral');
  ledger = voteFailed(ledger, 'a');
  ledger = voteFailed(ledger, 'a');
  assert.equal(ledger.get('a'), undefined);
});

test('the first save failing while the second is in flight keeps the game out, and the second success saves it', () => {
  let ledger = voteStarted(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a', 'neutral');
  ledger = voteFailed(ledger, 'a');
  assert.deepEqual(ids(ledger), ['b', 'c']);
  ledger = voteSaved(ledger, 'a', 'neutral');
  assert.deepEqual(ledger.get('a'), { inFlight: 0, pending: null, saved: 'neutral', savedAt: 0 });
});

test('a failed change of an already saved vote keeps the game saved', () => {
  const saved = voteSaved(voteStarted(emptyVoteLedger, 'a', 'would_play'), 'a', 'would_play');
  const failed = voteFailed(voteStarted(saved, 'a', 'neutral'), 'a');
  assert.deepEqual(failed.get('a'), { inFlight: 0, pending: null, saved: 'would_play', savedAt: 0 });
});

test('removing a vote lets the game come back to the deck', () => {
  const saved = voteSaved(voteStarted(emptyVoteLedger, 'a', 'would_play'), 'a', 'would_play');
  const removed = voteSaved(voteStarted(saved, 'a', null), 'a', null);
  assert.equal(removed.size, 0);
  assert.deepEqual(ids(removed), ['a', 'b', 'c']);
});

test('the deck skips reviewed games and keeps the held card first', () => {
  assert.deepEqual(ids(emptyVoteLedger, { reviewed: ['a'] }), ['b', 'c']);
  assert.deepEqual(ids(emptyVoteLedger, { held: 'c' }), ['c', 'a', 'b']);
  assert.deepEqual(ids(voteStarted(emptyVoteLedger, 'c', 'neutral'), { held: 'c' }), ['a', 'b'], 'a held card that is being saved is not shown');
});

test('games the server already counts as voted never enter the deck', () => {
  assert.deepEqual(quickDeckCards([item('x', '2026-12-04', true), ...stale], emptyVoteLedger).map(card => card.game.id), ['a', 'b', 'c']);
});

test('a tracked vote stays out of the deck while saving and comes back when the server refuses it', async () => {
  const store = createVoteLedgerStore();
  const ballot = voteBallot('club', 'me', '2027-02');
  assert.equal(ballot, 'club:me:2027-02');
  assert.equal(voteBallot(null, null, '2027-02'), 'none:anonymous:2027-02');
  let release: (value: { error: unknown }) => void = () => undefined;
  const saving = trackVote(store, ballot, 'a', 'would_play', () => new Promise(resolve => { release = resolve; }));
  assert.ok(voteLedgerExcludes(store.get(ballot), 'a'));
  release({ error: 'refused' });
  await saving;
  assert.equal(store.get(ballot).size, 0);
  await trackVote(store, ballot, 'b', 'neutral', async () => ({ error: null }));
  assert.ok(voteLedgerExcludes(store.get(ballot), 'b'));
  await assert.rejects(trackVote(store, ballot, 'c', 'neutral', async () => { throw new Error('offline'); }));
  assert.ok(!voteLedgerExcludes(store.get(ballot), 'c'));
});

test('a ranking fetched after a save drops the saved entry, so a later change made elsewhere counts', async () => {
  const store = createVoteLedgerStore();
  const ballot = voteBallot('club', 'me', '2027-02');
  await trackVote(store, ballot, 'a', 'would_play', async () => ({ error: null }));
  const before = [{ game: { id: 'a' }, myChoice: null }];
  assert.equal(wouldPlayUsed(before, store.get(ballot)), 1, 'the saved vote counts while the ranking is older than it');
  store.settle(ballot);
  assert.equal(store.get(ballot).size, 1, 'no ranking was fetched yet');
  const changedElsewhere = [{ game: { id: 'a' }, myChoice: 'neutral' as const }];
  await store.fetched(ballot, async () => changedElsewhere);
  store.settle(ballot);
  assert.equal(store.get(ballot).size, 0);
  assert.equal(wouldPlayUsed(changedElsewhere, store.get(ballot)), 0);
});

test('a ranking fetch that started before a save keeps that save in the ledger', async () => {
  const store = createVoteLedgerStore();
  const ballot = voteBallot('club', 'me', '2027-02');
  let respond: (value: string[]) => void = () => undefined;
  const fetching = store.fetched(ballot, () => new Promise<string[]>(resolve => { respond = resolve; }));
  await trackVote(store, ballot, 'a', 'would_play', async () => ({ error: null }));
  respond([]);
  await fetching;
  store.settle(ballot);
  assert.ok(voteLedgerExcludes(store.get(ballot), 'a'));
  await store.fetched(ballot, async () => []);
  store.settle(ballot);
  assert.equal(store.get(ballot).size, 0);
});

test('covering keeps votes still in flight and returns the same ledger when nothing is covered', () => {
  const ledger = voteStarted(voteSaved(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a', 'neutral', 1), 'b', 'would_play');
  assert.equal(voteLedgerCovered(ledger, 0), ledger);
  assert.deepEqual([...voteLedgerCovered(ledger, 1).keys()], ['b']);
});

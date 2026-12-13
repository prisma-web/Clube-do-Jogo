import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RankingItem } from './types';
import { answerInRound, quickVotingRound, undoInRound } from './quick-voting';
import { votingProgress } from './voting-progress';
import {
  ballotProgress,
  createVoteLedgerStore,
  emptyVoteLedger,
  quickDeckCards,
  quickDeckPosition,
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

const month = Array.from({ length: 20 }, (_, i) => item(`g${String(i + 1).padStart(2, '0')}`, `2026-12-${String(i + 1).padStart(2, '0')}`, i < 3));

test('the deck header counts the whole ballot: with 17 pending of 20 it walks 4 de 20, 5 de 20… and never grows while voting', () => {
  let ledger = emptyVoteLedger;
  let round = quickVotingRound('club:2026-12');
  const seen: string[] = [];
  for (let vote = 0; vote < 17; vote++) {
    const cards = quickDeckCards(month, ledger, { reviewed: round.reviewed });
    assert.ok(cards.length <= 8, 'the drawn list stays short');
    const { position, total } = quickDeckPosition(ballotProgress(month, ledger, round.reviewed));
    seen.push(`${position} de ${total}`);
    const top = cards[0].game.id;
    round = answerInRound(round, top);
    ledger = voteStarted(ledger, top, 'neutral');
    if (vote % 2 === 0) ledger = voteSaved(ledger, top, 'neutral', vote + 1);
  }
  assert.deepEqual(seen.slice(0, 3), ['4 de 20', '5 de 20', '6 de 20']);
  assert.equal(seen.at(-1), '20 de 20');
  assert.ok(seen.every(label => label.endsWith('de 20')));
  assert.deepEqual(quickDeckCards(month, ledger, { reviewed: round.reviewed }), []);
  assert.deepEqual(quickDeckPosition(ballotProgress(month, ledger)), { position: 20, total: 20 });
});

test('the deck header follows the cards answered in this round even when no vote reaches the ledger, and an undo moves it back', () => {
  const first = quickVotingRound('club:2026-12');
  const answered = answerInRound(answerInRound(first, 'g04'), 'g05');
  assert.deepEqual(quickDeckPosition(ballotProgress(month, emptyVoteLedger, answered.reviewed)), { position: 6, total: 20 });
  assert.deepEqual(quickDeckPosition(ballotProgress(month, emptyVoteLedger, answerInRound(answered, 'g01').reviewed)), { position: 6, total: 20 });
  assert.deepEqual(quickDeckPosition(ballotProgress(month, emptyVoteLedger, undoInRound(answered, 'g05').reviewed)), { position: 5, total: 20 });
  assert.deepEqual(ballotProgress(month, emptyVoteLedger, new Set(['elsewhere'])), ballotProgress(month));
});

test('the Votação progress counts votes in flight and saved ones before the ranking confirms them', () => {
  assert.deepEqual(votingProgress(month), { total: 20, voted: 3, pending: 17 });
  const saving = voteStarted(emptyVoteLedger, 'g10', 'would_play');
  assert.deepEqual(ballotProgress(month, saving), { total: 20, voted: 4, pending: 16 });
  const saved = voteSaved(voteStarted(saving, 'g11', 'neutral'), 'g11', 'neutral', 1);
  assert.deepEqual(ballotProgress(month, saved), { total: 20, voted: 5, pending: 15 });
});

test('a failed vote gives its game back to the pending count and moves the header back one place', () => {
  const failed = voteFailed(voteStarted(emptyVoteLedger, 'g10', 'neutral'), 'g10');
  assert.deepEqual(ballotProgress(month, failed), ballotProgress(month));
  assert.deepEqual(quickDeckPosition(ballotProgress(month, voteStarted(emptyVoteLedger, 'g10', 'neutral'))), { position: 5, total: 20 });
  assert.deepEqual(quickDeckPosition(ballotProgress(month, failed)), { position: 4, total: 20 });
});

test('removing a vote counts that game as pending while the removal saves, then follows the ranking', () => {
  const removing = voteStarted(emptyVoteLedger, 'g01', null);
  assert.deepEqual(ballotProgress(month, removing), { total: 20, voted: 2, pending: 18 });
  const removed = voteSaved(removing, 'g01', null, 1);
  const refreshed = month.map(entry => (entry.game.id === 'g01' ? { ...entry, votedByMe: false } : entry));
  assert.deepEqual(ballotProgress(refreshed, removed), { total: 20, voted: 2, pending: 18 });
});

test('a ledger entry for a game outside the ballot does not change the count', () => {
  const elsewhere = voteSaved(voteStarted(emptyVoteLedger, 'other', 'neutral'), 'other', 'neutral', 1);
  assert.deepEqual(ballotProgress(month, elsewhere), ballotProgress(month));
});

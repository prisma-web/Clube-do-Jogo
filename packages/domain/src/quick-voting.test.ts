import assert from 'node:assert/strict';
import test from 'node:test';
import {
  answerInRound,
  parseQuickVotingClosedAt,
  QUICK_VOTING_REST_MS,
  quickVotingOpensOnArrival,
  quickVoteFailedMessage,
  quickVotingResting,
  quickVotingRound,
  quickVoteLean,
  releaseChoice,
  roundForKey,
  undoInRound,
} from './quick-voting';
import { createVoteLedgerStore, emptyVoteLedger, quickDeckCards, voteFailed, voteSaved, voteStarted, wouldPlayUsed } from './vote-ledger';

const item = (id: string, votedByMe: boolean, addedAt: string, myChoice: 'would_play' | 'neutral' | 'would_not_play' | null = null) => ({
  game: { id },
  votedByMe,
  addedAt,
  myChoice,
});
const ids = (items: readonly { game: { id: string } }[]) => items.map(entry => entry.game.id);
const stale = [item('a', false, '2026-12-03'), item('b', false, '2026-12-02'), item('c', false, '2026-12-01')];

test('a vote saved in the deck stays out when the deck is reopened before the ranking refreshes', () => {
  const ledger = voteSaved(voteStarted(emptyVoteLedger, 'a', 'would_not_play'), 'a', 'would_not_play');
  let round = answerInRound(quickVotingRound('club:2026-12'), 'a');
  assert.deepEqual(ids(quickDeckCards(stale, ledger, { reviewed: round.reviewed })), ['b', 'c']);
  round = quickVotingRound(round.key);
  assert.deepEqual(ids(quickDeckCards(stale, ledger, { reviewed: round.reviewed })), ['b', 'c']);
});

test('a deck vote removed later on the ranking page comes back in the deck', () => {
  let ledger = voteSaved(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a', 'neutral');
  ledger = voteSaved(voteStarted(ledger, 'a', null), 'a', null);
  assert.deepEqual(ids(quickDeckCards(stale, ledger)), ['a', 'b', 'c']);
});

test('the round counts answers and forgets them on another ballot', () => {
  let round = answerInRound(answerInRound(quickVotingRound('k'), 'a'), 'b');
  assert.equal(round.reviewed.size, 2);
  round = undoInRound(round, 'b');
  assert.deepEqual([...round.reviewed], ['a']);
  assert.equal(roundForKey(round, 'k'), round);
  assert.equal(roundForKey(round, 'other').reviewed.size, 0);
});

test('Jogaria saved in the deck counts against the limit until the ranking confirms it, and only once after', () => {
  const ledger = voteSaved(voteStarted(emptyVoteLedger, 'a', 'would_play'), 'a', 'would_play');
  assert.equal(wouldPlayUsed(stale, ledger), 1);
  assert.equal(wouldPlayUsed([item('a', true, '2026-12-03', 'would_play')], ledger), 1);
  assert.equal(wouldPlayUsed([item('a', true, '2026-12-03', 'would_play')]), 1);
  assert.equal(wouldPlayUsed(stale, voteSaved(voteStarted(ledger, 'a', null), 'a', null)), 0);
});

test('a Jogaria still being saved already counts, and stops counting when it fails', () => {
  const saving = voteStarted(emptyVoteLedger, 'b', 'would_play');
  assert.equal(wouldPlayUsed(stale, saving), 1);
  assert.equal(wouldPlayUsed(stale, voteFailed(saving, 'b')), 0);
  assert.equal(wouldPlayUsed([], saving), 1, 'a game missing from a stale ranking still counts');
});

test('the latest choice in flight wins over the saved one and over the ranking', () => {
  const confirmed = [item('a', true, '2026-12-03', 'would_play')];
  const changing = voteStarted(emptyVoteLedger, 'a', 'neutral');
  assert.equal(wouldPlayUsed(confirmed, changing), 0);
  const again = voteStarted(voteSaved(voteStarted(emptyVoteLedger, 'a', 'neutral'), 'a', 'neutral'), 'a', 'would_play');
  assert.equal(wouldPlayUsed(stale, again), 1);
  const twice = voteStarted(voteStarted(emptyVoteLedger, 'a', 'would_play'), 'a', 'neutral');
  assert.equal(wouldPlayUsed(stale, voteSaved(twice, 'a', 'would_play')), 0, 'the newer neutral is still on its way');
  assert.equal(wouldPlayUsed(stale, voteSaved(voteSaved(twice, 'a', 'would_play'), 'a', 'neutral')), 0);
});

test('dragging down votes Neutro, dragging up springs back', () => {
  assert.equal(releaseChoice(10, 140, 0, 0), 'neutral');
  assert.equal(releaseChoice(0, 40, 0, 1200), 'neutral');
  assert.equal(releaseChoice(0, -200, 0, -1500), null);
  assert.equal(releaseChoice(5, 60, 0, 0), null);
  assert.equal(releaseChoice(0, 20, 0, 1200), null, 'a flick needs some travel');
});

test('dragging sideways votes Jogaria to the right and Não to the left', () => {
  assert.equal(releaseChoice(120, 30, 0, 0), 'would_play');
  assert.equal(releaseChoice(-120, 30, 0, 0), 'would_not_play');
  assert.equal(releaseChoice(40, 10, 1200, 0), 'would_play');
  assert.equal(releaseChoice(-40, 10, -1200, 0), 'would_not_play');
  assert.equal(releaseChoice(60, 10, 0, 0), null);
  assert.equal(releaseChoice(-60, 10, 1200, 0), null, 'a flick against the drag does not count');
});

test('the ledger store keeps one ledger per ballot and notifies only on change', () => {
  const store = createVoteLedgerStore();
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.update('club-1:2027-01', ledger => voteStarted(ledger, 'a', 'neutral'));
  store.update('club-1:2027-01', ledger => ledger);
  assert.equal(calls, 1);
  assert.equal(store.get('club-2:2027-01'), emptyVoteLedger);
  assert.equal(store.get('club-1:2027-01').size, 1);
  stop();
});

test('the deck rests for six hours after it is closed', () => {
  const closedAt = Date.UTC(2026, 11, 5, 12);
  assert.equal(QUICK_VOTING_REST_MS, 6 * 60 * 60 * 1000);
  assert.equal(quickVotingResting(null, closedAt), false);
  assert.equal(quickVotingResting(closedAt, closedAt + QUICK_VOTING_REST_MS - 1), true);
  assert.equal(quickVotingResting(closedAt, closedAt + QUICK_VOTING_REST_MS), false);
  assert.equal(quickVotingResting(closedAt + QUICK_VOTING_REST_MS + 1, closedAt), false);
});

test('the deck opens on arrival only when there is something to vote and it is not resting', () => {
  const now = Date.UTC(2026, 11, 5, 12);
  assert.equal(quickVotingOpensOnArrival(3, null, now), true);
  assert.equal(quickVotingOpensOnArrival(0, null, now), false);
  assert.equal(quickVotingOpensOnArrival(3, now - 60_000, now), false);
  assert.equal(quickVotingOpensOnArrival(3, now - QUICK_VOTING_REST_MS, now), true);
});

test('a stored closing time is read back or ignored when unusable', () => {
  assert.equal(parseQuickVotingClosedAt('1765000000000'), 1765000000000);
  assert.equal(parseQuickVotingClosedAt(null), null);
  assert.equal(parseQuickVotingClosedAt(''), null);
  assert.equal(parseQuickVotingClosedAt('ontem'), null);
  assert.equal(parseQuickVotingClosedAt('-5'), null);
});

test('only the stamp of the direction that wins shows while dragging', () => {
  assert.equal(quickVoteLean('would_play', 120, 10), 1);
  assert.equal(quickVoteLean('would_not_play', 120, 10), 0);
  assert.equal(quickVoteLean('neutral', 120, 10), 0);
  assert.equal(quickVoteLean('would_not_play', -60, 80), 0);
  assert.ok(quickVoteLean('neutral', -60, 80) > 0);
  assert.equal(quickVoteLean('neutral', 0, -200), 0);
  assert.equal(quickVoteLean('would_play', 10, 0), 0);
  assert.equal(quickVoteLean('neutral', 0, 400), 1);
});

test('a failed deck vote names the game, says the card came back and keeps the reason', () => {
  assert.equal(
    quickVoteFailedMessage('Hades', 'Sem conexão. Tente de novo.'),
    'O voto em “Hades” não foi salvo e a carta voltou para o topo. Sem conexão. Tente de novo.',
  );
});

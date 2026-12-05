import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pendingVotingItems, type RankingItem } from '@clube-do-jogo/domain';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { unvotedRankingItem } from '../../apps/mobile/src/state/optimistic-ranking';
import { createVoteLedgerStore, emptyVoteLedger, voteFailed, voteSaved, voteStarted } from '../../apps/mobile/src/state/vote-ledger';

const ballot = '0:me:club:2026-12:false';

function staleRanking(): RankingItem[] {
  return [1, 2, 3].map((index, order) => unvotedRankingItem(demoGames[index], `2026-12-0${order + 1}T00:00:00.000Z`));
}

function deck(ledger: ReadonlyMap<string, unknown>) {
  return pendingVotingItems(staleRanking(), ledger.keys()).map(item => item.game.id);
}

test('a saved vote never returns to the deck, even when a stale ranking arrives after the save', () => {
  const store = createVoteLedgerStore();
  const voted = demoGames[3].id;
  assert.equal(deck(store.get(ballot))[0], voted);
  store.update(ballot, ledger => voteStarted(ledger, voted, 'would_play'));
  assert.ok(!deck(store.get(ballot)).includes(voted), 'excluded while the save is in flight');
  store.update(ballot, ledger => voteSaved(ledger, voted, 'would_play'));
  assert.ok(!deck(store.get(ballot)).includes(voted), 'excluded after the save, whatever the ranking says');
});

test('the record outlives a remount of the deck: a new reader of the same ballot sees it', () => {
  const store = createVoteLedgerStore();
  const voted = demoGames[2].id;
  store.update(ballot, ledger => voteSaved(voteStarted(ledger, voted, 'neutral'), voted, 'neutral'));
  assert.equal(store.get(ballot).get(voted), 'saved');
  assert.equal(store.get('1:me:club:2026-12:false').size, 0, 'another session epoch starts empty');
});

test('a failed save puts the card back', () => {
  const voted = demoGames[3].id;
  const before = emptyVoteLedger.get(voted);
  const saving = voteStarted(emptyVoteLedger, voted, 'would_not_play');
  const failed = voteFailed(saving, voted, before);
  assert.deepEqual(deck(failed), deck(emptyVoteLedger));
});

test('a failed change of an already saved vote keeps the game out of the deck', () => {
  const voted = demoGames[3].id;
  const saved = voteSaved(emptyVoteLedger, voted, 'would_play');
  const failed = voteFailed(voteStarted(saved, voted, 'neutral'), voted, saved.get(voted));
  assert.equal(failed.get(voted), 'saved');
});

test('removing a vote on the voting screen lets the game come back to the deck', () => {
  const voted = demoGames[3].id;
  const saved = voteSaved(emptyVoteLedger, voted, 'would_play');
  assert.ok(deck(voteSaved(saved, voted, null)).includes(voted));
  assert.equal(voteStarted(emptyVoteLedger, voted, null), emptyVoteLedger);
});

test('subscribers hear each change once and nothing when the ledger is unchanged', () => {
  const store = createVoteLedgerStore();
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.update(ballot, ledger => voteStarted(ledger, 'g', 'would_play'));
  store.update(ballot, ledger => voteStarted(ledger, 'g', 'would_play'));
  stop();
  store.update(ballot, ledger => voteSaved(ledger, 'g', 'would_play'));
  assert.equal(calls, 1);
});

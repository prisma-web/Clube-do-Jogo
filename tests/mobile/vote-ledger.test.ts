import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quickDeckCards, voteSaved, voteStarted, type RankingItem } from '@clube-do-jogo/domain';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { unvotedRankingItem } from '../../apps/mobile/src/state/optimistic-ranking';
import { createVoteLedgerStore } from '../../apps/mobile/src/state/vote-ledger';

const ballot = '0:me:club:2026-12:false';

function staleRanking(): RankingItem[] {
  return [1, 2, 3].map((index, order) => unvotedRankingItem(demoGames[index], `2026-12-0${order + 1}T00:00:00.000Z`));
}

test('a vote saved before the deck remounts stays out of the new deck, whatever the ranking says', () => {
  const store = createVoteLedgerStore();
  const voted = demoGames[3].id;
  store.update(ballot, ledger => voteSaved(voteStarted(ledger, voted), voted, 'would_play'));
  const remounted = quickDeckCards(staleRanking(), store.get(ballot)).map(item => item.game.id);
  assert.ok(!remounted.includes(voted));
  assert.equal(store.get('1:me:club:2026-12:false').size, 0, 'another session epoch starts empty');
});

test('subscribers hear each change once and nothing when the ledger is unchanged', () => {
  const store = createVoteLedgerStore();
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.update(ballot, ledger => voteStarted(ledger, 'g'));
  store.update(ballot, ledger => ledger);
  stop();
  store.update(ballot, ledger => voteSaved(ledger, 'g', 'would_play'));
  assert.equal(calls, 1);
});

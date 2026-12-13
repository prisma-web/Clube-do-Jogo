import assert from 'node:assert/strict';
import test from 'node:test';
import { demoGames } from './demo';
import { REVEAL_PACK, REVEAL_PACK_PROTOTYPE, revealCards, revealDuration, revealFlip } from './reveal-pack';

const item = (index: number, totalPoints: number, myChoice: 'would_play' | 'neutral' | null = null) => ({ game: demoGames[index], totalPoints, myChoice });

test('o protótipo do pacote de votos está desligado', () => {
  assert.equal(REVEAL_PACK_PROTOTYPE, false);
});

test('o vencedor é a última carta e só brilha se a pessoa jogaria', () => {
  const cards = revealCards([item(0, 3, 'would_play'), item(1, 9, 'would_play'), item(2, 1)]);
  assert.deepEqual(cards.map((c) => [c.points, c.glows]), [[1, false], [3, false], [9, true]]);
  assert.equal(revealCards([item(0, 9, 'neutral'), item(1, 3)]).some((c) => c.glows), false);
  assert.equal(revealCards([item(0, 0, 'would_play')])[0].glows, false);
});

test('o pacote leva no máximo cinco cartas e elas viram uma depois da outra', () => {
  assert.equal(revealCards([0, 1, 2, 3, 4, 5, 6].map((i) => item(i, i))).length, REVEAL_PACK.cards);
  assert.equal(revealFlip(0, 0), 0);
  assert.equal(revealFlip(REVEAL_PACK.flipMs, 0), 1);
  assert.equal(revealFlip(REVEAL_PACK.dealMs, 1), 0);
  assert.equal(revealFlip(revealDuration(5), 4), 1);
});

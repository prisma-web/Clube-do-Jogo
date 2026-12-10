import assert from 'node:assert/strict';
import test from 'node:test';
import { rankTrending, TRENDING, type TrendingSignal } from './trending';

test('games come by score, ties by id, each with the number of people who qualified it', () => {
  const signals: TrendingSignal[] = [
    { game_id: 'quiet', score: 2, people: 3 },
    { game_id: 'hot', score: 9, people: 5 },
    { game_id: 'tied-b', score: 4, people: 3 },
    { game_id: 'tied-a', score: 4, people: 4 },
  ];
  assert.deepEqual(rankTrending(signals), [
    { game_id: 'hot', people: 5 },
    { game_id: 'tied-a', people: 4 },
    { game_id: 'tied-b', people: 3 },
    { game_id: 'quiet', people: 3 },
  ]);
});

test('a game below the minimum of people never enters, however high its score', () => {
  const ranked = rankTrending([{ game_id: 'pair', score: 50, people: TRENDING.minPeople - 1 }, { game_id: 'crowd', score: 1, people: TRENDING.minPeople }]);
  assert.deepEqual(ranked, [{ game_id: 'crowd', people: TRENDING.minPeople }]);
});

test('nothing is invented: no signals, no list', () => {
  assert.deepEqual(rankTrending([]), []);
});

test('the list stops at its size and ignores broken or empty scores', () => {
  const many = Array.from({ length: TRENDING.size + 5 }, (_, n) => ({ game_id: `g${String(n).padStart(2, '0')}`, score: 100 - n, people: 3 }));
  const ranked = rankTrending([...many, { game_id: 'nan', score: Number.NaN, people: 9 }, { game_id: 'zero', score: 0, people: 9 }]);
  assert.equal(ranked.length, TRENDING.size);
  assert.equal(ranked[0].game_id, 'g00');
  assert.ok(!ranked.some(({ game_id }) => game_id === 'nan' || game_id === 'zero'));
});

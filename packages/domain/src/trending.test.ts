import assert from 'node:assert/strict';
import test from 'node:test';
import { rankTrending, releaseScore, TRENDING, type TrendingSignal } from './trending';

const TODAY = '2026-12-10';

test('community games with enough people come first, by score, and carry their head count', () => {
  const signals: TrendingSignal[] = [
    { game_id: 'quiet', score: 2, people: 3 },
    { game_id: 'hot', score: 9, people: 5 },
    { game_id: 'tied-b', score: 4, people: 3 },
    { game_id: 'tied-a', score: 4, people: 4 },
  ];
  assert.deepEqual(rankTrending(signals, [], TODAY), [
    { game_id: 'hot', people: 5 },
    { game_id: 'tied-a', people: 4 },
    { game_id: 'tied-b', people: 3 },
    { game_id: 'quiet', people: 3 },
  ]);
});

test('a game played by fewer people than the minimum fills the list without a head count, one person alone never shows', () => {
  const ranked = rankTrending(
    [{ game_id: 'pair', score: 50, people: TRENDING.minPeople - 1 }, { game_id: 'crowd', score: 1, people: TRENDING.minPeople }, { game_id: 'alone', score: 80, people: 1 }],
    [],
    TODAY,
  );
  assert.deepEqual(ranked, [{ game_id: 'crowd', people: TRENDING.minPeople }, { game_id: 'pair', people: null }]);
});

test('a quiet community is blended with fresh releases, newest first, never with old or future ones', () => {
  const ranked = rankTrending(
    [{ game_id: 'pair', score: 3, people: 2 }],
    [
      { id: 'old', release_date: '2025-01-10' },
      { id: 'future', release_date: '2026-12-25' },
      { id: 'month-only', release_date: '2026-12' },
      { id: 'undated', release_date: null },
      { id: 'week', release_date: '2026-12-03' },
      { id: 'today', release_date: TODAY },
      { id: 'pair', release_date: '2026-12-09' },
    ],
    TODAY,
  );
  assert.deepEqual(ranked, [
    { game_id: 'pair', people: null },
    { game_id: 'today', people: null },
    { game_id: 'week', people: null },
  ]);
});

test('community trends always beat releases, and a release a trend already holds is not repeated', () => {
  const ranked = rankTrending([{ game_id: 'hit', score: 0.1, people: 3 }], [{ id: 'hit', release_date: TODAY }, { id: 'new', release_date: TODAY }], TODAY);
  assert.deepEqual(ranked, [{ game_id: 'hit', people: 3 }, { game_id: 'new', people: null }]);
});

test('the list stops at its size and ignores broken or empty scores', () => {
  const many = Array.from({ length: TRENDING.size + 5 }, (_, n) => ({ game_id: `g${String(n).padStart(2, '0')}`, score: 100 - n, people: 3 }));
  const ranked = rankTrending([...many, { game_id: 'nan', score: Number.NaN, people: 9 }, { game_id: 'zero', score: 0, people: 9 }], [], TODAY);
  assert.equal(ranked.length, TRENDING.size);
  assert.equal(ranked[0].game_id, 'g00');
  assert.ok(!ranked.some(({ game_id }) => game_id === 'nan' || game_id === 'zero'));
});

test('a release halves its weight every half-life and drops out after the window', () => {
  assert.equal(releaseScore(TODAY, TODAY), TRENDING.releaseWeight);
  assert.equal(releaseScore('2026-11-19', TODAY), TRENDING.releaseWeight / 2);
  assert.equal(releaseScore('2026-08-12', TODAY), TRENDING.releaseWeight * 0.5 ** (TRENDING.releaseWindowDays / TRENDING.releaseHalfLifeDays));
  assert.equal(releaseScore('2026-08-11', TODAY), 0);
  assert.equal(releaseScore('not a date', TODAY), 0);
});

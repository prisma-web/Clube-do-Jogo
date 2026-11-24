import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanLogCriteria, logCriteriaAverage,
  favoriteSlots, formatStars, formatStarsNumber, GAME_STATUS_LABELS, GAME_STATUSES, isDiaryVisibility, isFinishedStatus, isGameStatus,
  isLogRating, loadedTail, logRatingFromTenPoint, ratingDistribution, ratingToStars, shouldHideReview, starParts, starsToRating, statusFromProgress,
} from './diary';

test('half-star rating: stored 1-10, shown as 0.5-5 stars', () => {
  assert.deepEqual([1, 2, 7, 10].map(ratingToStars), [0.5, 1, 3.5, 5]);
  assert.deepEqual([0.5, 1, 3.5, 5].map(starsToRating), [1, 2, 7, 10]);
  for (let rating = 1; rating <= 10; rating++) assert.equal(starsToRating(ratingToStars(rating)), rating);
  assert.equal(starsToRating(3.74), 7, 'snaps to the nearest half star');
  assert.equal(starsToRating(3.76), 8);
  assert.equal(starsToRating(0.2), 1, 'anything above zero is at least half a star');
  assert.equal(starsToRating(9), 10, 'clamped to five stars');
  for (const none of [0, -1, null, undefined, Number.NaN]) assert.equal(starsToRating(none), null);
  for (const invalid of [0, 11, 3.5, null, undefined]) assert.equal(ratingToStars(invalid as number), null);
  assert.deepEqual([isLogRating(1), isLogRating(10), isLogRating(0), isLogRating(7.5), isLogRating('7')], [true, true, false, false, false]);
});

test('drawing and reading stars', () => {
  assert.deepEqual(starParts(7), { full: 3, half: true, empty: 1 });
  assert.deepEqual(starParts(10), { full: 5, half: false, empty: 0 });
  assert.deepEqual(starParts(null), { full: 0, half: false, empty: 5 });
  assert.equal(formatStars(7), '★★★½');
  assert.equal(formatStars(1), '½');
  assert.equal(formatStars(null), '');
  assert.equal(formatStarsNumber(7), '3,5');
  assert.equal(formatStarsNumber(8), '4');
  assert.equal(formatStarsNumber(null), '');
  assert.deepEqual([8.5, 10, 0.4, 0, null].map(logRatingFromTenPoint), [9, 10, 1, null, null]);
});

test('rating distribution for the profile chart', () => {
  assert.deepEqual(ratingDistribution({ '1': 2, '8': 5, '10': 1, '11': 9, x: 3 }), [2, 0, 0, 0, 0, 0, 0, 5, 0, 1]);
  assert.deepEqual(ratingDistribution([8, 8, 1, null, 12, 3.5]), [1, 0, 0, 0, 0, 0, 0, 2, 0, 0]);
  assert.deepEqual(ratingDistribution(null), Array(10).fill(0));
});

test('statuses, visibility and what the cycle progress feeds', () => {
  assert.deepEqual(GAME_STATUSES.map(s => GAME_STATUS_LABELS[s]), ['Quero jogar', 'Jogando', 'Pausado', 'Finalizado', '100%', 'Abandonado']);
  assert.deepEqual([isGameStatus('paused'), isGameStatus('started'), isDiaryVisibility('followers'), isDiaryVisibility('club_members')], [true, false, true, false]);
  assert.deepEqual(GAME_STATUSES.map(isFinishedStatus), [false, false, false, true, true, false]);
  assert.deepEqual([statusFromProgress('not_started'), statusFromProgress('started'), statusFromProgress('finished')], [null, 'playing', 'finished']);
});

test('spoilers and the four favorite slots', () => {
  const review = { review: 'O vilão é o narrador', spoiler: true, user_id: 'ana' };
  assert.equal(shouldHideReview(review, 'bruno'), true);
  assert.equal(shouldHideReview(review, 'ana'), false, 'the author always sees it');
  assert.equal(shouldHideReview({ ...review, spoiler: false }, 'bruno'), false);
  assert.equal(shouldHideReview({ ...review, review: null }, 'bruno'), false);
  const slots = favoriteSlots([{ game: 'c', position: 3 }, { game: 'a', position: 1 }, { game: 'legacy', position: null }, { game: 'x', position: 9 }]);
  assert.deepEqual(slots.map(s => s?.game ?? null), ['a', null, 'c', null, null]);
});

test('criteria ratings: only rated criteria are kept; the average is a half-star hint', () => {
  assert.equal(cleanLogCriteria(null), null);
  assert.equal(cleanLogCriteria({ graphics: null, fun: undefined }), null);
  assert.deepEqual(cleanLogCriteria({ fun: 10, graphics: 7, story: null, music: 11, gameplay: 2.5 }), { graphics: 7, fun: 10 });
  assert.equal(logCriteriaAverage({ graphics: 7, fun: 10 }), 9, '8.5 rounds to 4.5 stars');
  assert.equal(logCriteriaAverage({ story: 1, music: 2 }), 2);
  assert.equal(logCriteriaAverage({}), null);
});

test('loadedTail keeps the older pages after a refreshed first page, without gaps or repeats', () => {
  const key = (row: string) => row;
  assert.deepEqual(loadedTail(['a', 'b'], ['a', 'b', 'c', 'd'], key), ['c', 'd']);
  // A new row on top pushes "b" past the first page: the tail starts after the fresh page's last row.
  assert.deepEqual(loadedTail(['n', 'a'], ['a', 'b', 'c', 'd'], key), ['b', 'c', 'd']);
  // A deleted row pulls "c" into the first page: it is not repeated.
  assert.deepEqual(loadedTail(['a', 'c'], ['a', 'b', 'c', 'd'], key), ['d']);
  assert.deepEqual(loadedTail(['x', 'y'], ['a', 'b', 'c'], key), [], 'no anchor: drop the tail');
  assert.deepEqual(loadedTail(['a', 'b'], ['a', 'b'], key), []);
  assert.deepEqual(loadedTail([], ['a', 'b'], key), []);
});

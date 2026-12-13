import assert from 'node:assert/strict';
import test from 'node:test';
import { FAVORITE_FAN, favoriteFan, favoriteFanOffset, favoriteHandOffset } from './favorites-fan';

test('a few favourites fan out in an arch, the middle one upright', () => {
  assert.deepEqual([0, 1, 2].map((index) => favoriteFan(favoriteFanOffset(index, 3), 3)), [
    { tilt: -3, drop: 4 },
    { tilt: 0, drop: 0 },
    { tilt: 3, drop: 4 },
  ]);
  assert.deepEqual(favoriteFan(0, 1), { tilt: FAVORITE_FAN.single, drop: 0 });
});

test('a long row bends the same arch around the centre of the screen, and never more', () => {
  assert.equal(favoriteHandOffset(195, 0, 390, 100), 0);
  assert.equal(favoriteHandOffset(395, 0, 390, 100), 2);
  assert.equal(favoriteHandOffset(395, 200, 390, 100), 0, 'scrolling brings a card to the middle');
  assert.deepEqual(favoriteFan(2, 12), { tilt: 6, drop: 16 }, 'the edge of the screen matches the web’s scroll arch');
  assert.deepEqual(favoriteFan(-5, 12), { tilt: -6, drop: 16 });
  assert.deepEqual(favoriteFan(1, 12), { tilt: 3, drop: 4 });
});

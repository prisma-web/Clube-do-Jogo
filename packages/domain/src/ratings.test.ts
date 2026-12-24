import assert from 'node:assert/strict';
import test from 'node:test';
import { pickStarsForm, ratingForScale, ratingFromScale, starsRowWidth } from './ratings';

test('converts stored ten-point ratings for display and back', () => {
  assert.equal(ratingForScale(8, 5), 4);
  assert.equal(ratingForScale(8, 10), 8);
  assert.equal(ratingFromScale(4, 5), 8);
  assert.equal(ratingFromScale(8, 10), 8);
});

test('measures a row of drawn stars', () => {
  assert.equal(starsRowWidth(0, 14), 0);
  assert.equal(starsRowWidth(1, 14), 14);
  assert.equal(starsRowWidth(5, 14), 74);
  assert.equal(starsRowWidth(5, 18, 2), 98);
});

test('draws the stars only when they fit, else one star and the number', () => {
  const needed = starsRowWidth(5, 14);
  assert.equal(pickStarsForm(200, needed), 'long');
  assert.equal(pickStarsForm(needed, needed), 'long');
  assert.equal(pickStarsForm(needed - 0.4, needed), 'long');
  assert.equal(pickStarsForm(needed - 1, needed), 'short');
  assert.equal(pickStarsForm(0, needed), 'short');
});

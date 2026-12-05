import assert from 'node:assert/strict';
import { test } from 'node:test';
import { swipeDismissDirection } from './swipe-dismiss';

const WIDTH = 360;

test('a slow drag closes only past 35% of the width, in either direction', () => {
  assert.equal(swipeDismissDirection(0.36 * WIDTH, 0, WIDTH), 1);
  assert.equal(swipeDismissDirection(-0.36 * WIDTH, 0, WIDTH), -1);
  assert.equal(swipeDismissDirection(0.34 * WIDTH, 0, WIDTH), 0);
  assert.equal(swipeDismissDirection(-0.34 * WIDTH, 0, WIDTH), 0);
});

test('a quick fling closes after a short distance, but a tiny twitch never does', () => {
  assert.equal(swipeDismissDirection(40, 900, WIDTH), 1);
  assert.equal(swipeDismissDirection(-40, -900, WIDTH), -1);
  assert.equal(swipeDismissDirection(10, 900, WIDTH), 0);
});

test('flinging back toward the start keeps it open', () => {
  assert.equal(swipeDismissDirection(0.6 * WIDTH, -900, WIDTH), 0);
  assert.equal(swipeDismissDirection(-0.6 * WIDTH, 900, WIDTH), 0);
});

test('nothing closes without movement or a measured width', () => {
  assert.equal(swipeDismissDirection(0, 900, WIDTH), 0);
  assert.equal(swipeDismissDirection(200, 0, 0), 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SWIPE_EDGE,
  SWIPE_ENTRANCE,
  SWIPE_FOLLOW,
  SWIPE_LEAVE,
  isNearScreenEdge,
  isSidewaysDrag,
  panelStartOffset,
  swipeCommitIndex,
  swipeEntranceOffset,
  swipeLeaveOffset,
  swipeNeighbour,
  swipePanelOffset,
  swipePanelOpacity,
} from '../../apps/mobile/src/components/swipe-tabs-core';

const WIDTH = 390;

test('touches that start at the screen edges belong to the system back gesture', () => {
  assert.equal(isNearScreenEdge(SWIPE_EDGE - 1, WIDTH), true);
  assert.equal(isNearScreenEdge(WIDTH - SWIPE_EDGE + 1, WIDTH), true);
  assert.equal(isNearScreenEdge(SWIPE_EDGE, WIDTH), false);
  assert.equal(isNearScreenEdge(WIDTH / 2, WIDTH), false);
});

test('swiping left goes to the next tab and right to the previous one, never past the ends', () => {
  assert.equal(swipeNeighbour(0, 3, -50), 1);
  assert.equal(swipeNeighbour(1, 3, 50), 0);
  assert.equal(swipeNeighbour(0, 3, 50), null);
  assert.equal(swipeNeighbour(2, 3, -50), null);
  assert.equal(swipeNeighbour(1, 3, 0), null);
});

test('the panel follows the finger at half speed toward a neighbour and resists at the ends', () => {
  assert.equal(swipePanelOffset(-100, WIDTH, true), -100 * SWIPE_FOLLOW);
  const resisted = swipePanelOffset(200, WIDTH, false);
  assert.ok(resisted > 0 && resisted < 40, `resisted ${resisted}`);
  assert.ok(swipePanelOffset(400, WIDTH, false) < 400 * 0.18);
});

test('the panel fades to 40% at full travel and never below', () => {
  assert.equal(swipePanelOpacity(0, WIDTH), 1);
  assert.equal(swipePanelOpacity(WIDTH, WIDTH), 0.4);
  assert.equal(swipePanelOpacity(-WIDTH * 2, WIDTH), 0.4);
});

test('a slow drag commits only past 30% of the width', () => {
  assert.equal(swipeCommitIndex(0, 3, -0.31 * WIDTH, 0, WIDTH), 1);
  assert.equal(swipeCommitIndex(0, 3, -0.29 * WIDTH, 0, WIDTH), 0);
});

test('a flick commits after a short distance in the same direction only', () => {
  assert.equal(swipeCommitIndex(1, 3, 40, 500, WIDTH), 0);
  assert.equal(swipeCommitIndex(1, 3, 20, 900, WIDTH), 1);
  assert.equal(swipeCommitIndex(1, 3, 40, -500, WIDTH), 1);
});

test('a swipe at the first or last tab never changes the tab', () => {
  assert.equal(swipeCommitIndex(0, 3, WIDTH, 2000, WIDTH), 0);
  assert.equal(swipeCommitIndex(2, 3, -WIDTH, -2000, WIDTH), 2);
});

test('the new tab enters from the side of the swipe, at most 72 pt away', () => {
  assert.equal(swipeEntranceOffset(WIDTH, 1), SWIPE_ENTRANCE);
  assert.equal(swipeEntranceOffset(WIDTH, -1), -SWIPE_ENTRANCE);
  assert.equal(swipeEntranceOffset(200, 1), 40);
});

test('on release the old tab keeps going the way the finger went', () => {
  assert.equal(swipeLeaveOffset(-60, 1), -60 - SWIPE_LEAVE);
  assert.equal(swipeLeaveOffset(60, -1), 60 + SWIPE_LEAVE);
});

test('a tab changed past its beginning starts at its beginning, below the bar', () => {
  assert.equal(panelStartOffset(0, 400), null);
  assert.equal(panelStartOffset(400, 400), null);
  assert.equal(panelStartOffset(1500, 400), 320);
  assert.equal(panelStartOffset(90, 40), 0);
});

test('only a drag that goes sideways takes the touch away from a button', () => {
  assert.equal(isSidewaysDrag(10, 4), true);
  assert.equal(isSidewaysDrag(-24, 10), true);
  assert.equal(isSidewaysDrag(9, 0), false);
  assert.equal(isSidewaysDrag(12, 30), false);
});

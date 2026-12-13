import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornerPoint, miniSize, nearestCorner, projected, shouldDock, thrownAway, videoSize } from '../../apps/mobile/src/areas/games/trailer-geometry';

const area = { width: 400, height: 800, top: 90, bottom: 100 };
const mini = { width: 200, height: 112 };

test('the video is 16:9 across the screen and the mini player is a bounded share of it', () => {
  assert.deepEqual(videoSize(400), { width: 400, height: 225 });
  assert.deepEqual(miniSize(400), { width: 220, height: 124 });
  assert.equal(miniSize(280).width, 180);
  assert.equal(miniSize(900).width, 260);
});

test('the trailer docks once less than 85% of it is in view, only while playing', () => {
  assert.equal(shouldDock(0, 200, false, true), false);
  assert.equal(shouldDock(30, 200, false, true), false);
  assert.equal(shouldDock(31, 200, false, true), true);
  assert.equal(shouldDock(500, 200, false, false), false);
});

test('a docked trailer returns only when it is nearly all in view, so a scroll at the edge does not flicker', () => {
  assert.equal(shouldDock(25, 200, true, true), true);
  assert.equal(shouldDock(19, 200, true, true), false);
  assert.equal(shouldDock(-40, 200, true, true), false);
});

test('a paused or finished trailer goes back to its place in the page', () => {
  assert.equal(shouldDock(500, 200, true, false), false);
});

test('each corner keeps the mini player clear of the header above and the tab bar below', () => {
  assert.deepEqual(cornerPoint('top-left', area, mini), { x: 12, y: 102 });
  assert.deepEqual(cornerPoint('top-right', area, mini), { x: 188, y: 102 });
  assert.deepEqual(cornerPoint('bottom-left', area, mini), { x: 12, y: 576 });
  assert.deepEqual(cornerPoint('bottom-right', area, mini), { x: 188, y: 576 });
});

test('a release snaps to the corner the movement points at', () => {
  assert.equal(nearestCorner({ x: 20, y: 120 }, area, mini), 'top-left');
  assert.equal(nearestCorner({ x: 180, y: 500 }, area, mini), 'bottom-right');
  assert.equal(nearestCorner(projected({ x: 188, y: 576 }, { x: -600, y: -2000 }), area, mini), 'top-left');
});

test('only a movement that carries the centre off a side or the bottom throws the player away', () => {
  assert.equal(thrownAway({ x: 12, y: 576 }, area, mini), false);
  assert.equal(thrownAway(projected({ x: 188, y: 576 }, { x: 1200, y: 0 }), area, mini), true);
  assert.equal(thrownAway({ x: -101, y: 300 }, area, mini), true);
  assert.equal(thrownAway({ x: 100, y: 760 }, area, mini), true);
  assert.equal(thrownAway({ x: 100, y: -300 }, area, mini), false);
});

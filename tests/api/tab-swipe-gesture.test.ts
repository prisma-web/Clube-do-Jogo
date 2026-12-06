import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TAB_SWIPE,
  entranceOffset,
  followFinger,
  lockDirection,
  nextTabIndex,
  shouldCommit,
  tabScrollTarget,
} from "../../apps/web/src/components/ui/tab-swipe-gesture";
import { FingerSpeed } from "../../apps/web/src/lib/touch";

const width = 390;

test("the panel follows the finger at half speed toward a neighbouring tab and fades", () => {
  const toNext = followFinger({ dx: -100, index: 0, count: 3, width, reduced: false });
  assert.equal(toNext.can, true);
  assert.equal(toNext.x, -50);
  assert.ok(Math.abs(toNext.opacity - (1 - (50 / width) * 0.6)) < 1e-9);
  const toPrevious = followFinger({ dx: 100, index: 2, count: 3, width, reduced: false });
  assert.equal(toPrevious.can, true);
  assert.equal(toPrevious.x, 50);
});

test("the first and last tabs resist and never fade", () => {
  const first = followFinger({ dx: 200, index: 0, count: 3, width, reduced: false });
  assert.equal(first.can, false);
  assert.equal(first.opacity, 1);
  assert.ok(first.x > 0 && first.x < 40, `resisted offset ${first.x}`);
  const last = followFinger({ dx: -width, index: 2, count: 3, width, reduced: false });
  assert.equal(last.can, false);
  assert.ok(last.x < 0 && last.x > -40, `resisted offset ${last.x}`);
});

test("reduced motion never moves the panel, only dissolves toward a real neighbour", () => {
  const toNext = followFinger({ dx: -width / 2, index: 0, count: 2, width, reduced: true });
  assert.equal(toNext.x, 0);
  assert.equal(toNext.opacity, 0.75);
  const atEdge = followFinger({ dx: width / 2, index: 0, count: 2, width, reduced: true });
  assert.deepEqual(atEdge, { can: false, x: 0, opacity: 1 });
});

test("the swipe locks only when clearly sideways and the page did not scroll", () => {
  assert.equal(lockDirection(6, 2, 0), "pending");
  assert.equal(lockDirection(30, 5, 0), "horizontal");
  assert.equal(lockDirection(-30, 5, 0), "horizontal");
  assert.equal(lockDirection(14, 12, 0), "abandon");
  assert.equal(lockDirection(5, 40, 0), "abandon");
  assert.equal(lockDirection(30, 0, 3), "abandon");
  assert.equal(lockDirection(15, 10, 0), "horizontal");
});

test("release commits past 30% of the width or on a flick in the drag direction", () => {
  assert.equal(shouldCommit({ dx: -width * 0.31, velocity: 0, width, can: true }), true);
  assert.equal(shouldCommit({ dx: -width * 0.29, velocity: 0, width, can: true }), false);
  assert.equal(shouldCommit({ dx: -40, velocity: -0.5, width, can: true }), true);
  assert.equal(shouldCommit({ dx: -40, velocity: 0.5, width, can: true }), false);
  assert.equal(shouldCommit({ dx: -TAB_SWIPE.flickDistance, velocity: -1, width, can: true }), false);
  assert.equal(shouldCommit({ dx: -40, velocity: -0.3, width, can: true }), false);
  assert.equal(shouldCommit({ dx: -width, velocity: -2, width, can: false }), false);
});

test("finger speed uses the last 100 ms of samples", () => {
  const finger = new FingerSpeed();
  assert.equal(finger.at(0), 0);
  for (const [at, position] of [
    [0, 300],
    [50, 290],
    [150, 250],
    [200, 200],
  ] as const)
    finger.add(at, position);
  assert.equal(finger.at(220), (200 - 250) / (200 - 150));
  assert.equal(finger.at(400), 0);
});

test("the new tab enters from the swipe side, at most 72 px away", () => {
  assert.equal(entranceOffset(1, width), 72);
  assert.equal(entranceOffset(-1, width), -72);
  assert.equal(entranceOffset(1, 200), 40);
});

test("arrow keys wrap, Home and End jump, other keys are ignored", () => {
  assert.equal(nextTabIndex("ArrowRight", 2, 3), 0);
  assert.equal(nextTabIndex("ArrowLeft", 0, 3), 2);
  assert.equal(nextTabIndex("Home", 2, 3), 0);
  assert.equal(nextTabIndex("End", 0, 3), 2);
  assert.equal(nextTabIndex("Enter", 0, 3), null);
});

const bar = { barTop: 400, barBottom: 444, headerBottom: 64 };

test("a tab chosen on a visible bar leaves the page where it is", () => {
  assert.equal(tabScrollTarget({ ...bar, from: 0, kept: 900, swiped: false }), 0);
  assert.equal(tabScrollTarget({ ...bar, from: 336, kept: 900, swiped: false }), 336);
  assert.equal(tabScrollTarget({ ...bar, from: 200, kept: 900, swiped: true }), 200);
});

test("past the bar, a new tab starts at its beginning and a known one where it was", () => {
  assert.equal(tabScrollTarget({ ...bar, from: 1500, kept: undefined, swiped: true }), 336);
  assert.equal(tabScrollTarget({ ...bar, from: 336, kept: 1500, swiped: true }), 1500);
  assert.equal(tabScrollTarget({ ...bar, from: 335.6, kept: 1500, swiped: true }), 1500);
  assert.equal(tabScrollTarget({ ...bar, from: 1500, kept: 100, swiped: false }), 336);
});

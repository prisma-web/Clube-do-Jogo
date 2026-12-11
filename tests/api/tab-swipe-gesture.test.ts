import assert from "node:assert/strict";
import { test } from "node:test";
import { nextTabIndex, tabScrollTarget } from "../../apps/web/src/components/ui/tab-swipe-gesture";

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

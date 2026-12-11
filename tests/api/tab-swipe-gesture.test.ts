import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nextTabIndex,
  swipeAxis,
  swipeOffset,
  swipeTarget,
  tabStartScroll,
} from "../../apps/web/src/components/ui/tab-swipe-gesture";

test("arrow keys wrap, Home and End jump, other keys are ignored", () => {
  assert.equal(nextTabIndex("ArrowRight", 2, 3), 0);
  assert.equal(nextTabIndex("ArrowLeft", 0, 3), 2);
  assert.equal(nextTabIndex("Home", 2, 3), 0);
  assert.equal(nextTabIndex("End", 0, 3), 2);
  assert.equal(nextTabIndex("Enter", 0, 3), null);
});

const bar = { barTop: 400, headerBottom: 64 };

test("a tab chosen while the bar is at or below its resting place leaves the page where it is", () => {
  assert.equal(tabStartScroll({ ...bar, from: 0 }), 0);
  assert.equal(tabStartScroll({ ...bar, from: 200 }), 200);
  assert.equal(tabStartScroll({ ...bar, from: 336 }), 336);
});

test("scrolled into a tab, the next tab starts at its top with the bar under the header", () => {
  assert.equal(tabStartScroll({ ...bar, from: 337 }), 336);
  assert.equal(tabStartScroll({ ...bar, from: 1500 }), 336);
  assert.equal(tabStartScroll({ barTop: 30, headerBottom: 64, from: 900 }), 0);
});

test("a gesture is claimed only after it moves, and by its dominant axis", () => {
  assert.equal(swipeAxis(4, 3), null);
  assert.equal(swipeAxis(14, 3), "x");
  assert.equal(swipeAxis(-14, 11), "x");
  assert.equal(swipeAxis(12, 11), "y");
  assert.equal(swipeAxis(2, -14), "y");
});

const swipe = { width: 360, index: 1, count: 3 };

test("a long or fast swipe moves one tab toward the finger; a short slow one stays", () => {
  assert.equal(swipeTarget({ ...swipe, dx: -80, ms: 600 }), 2);
  assert.equal(swipeTarget({ ...swipe, dx: 80, ms: 600 }), 0);
  assert.equal(swipeTarget({ ...swipe, dx: -40, ms: 60 }), 2);
  assert.equal(swipeTarget({ ...swipe, dx: -40, ms: 600 }), null);
  assert.equal(swipeTarget({ ...swipe, dx: -20, ms: 10 }), null);
});

test("a swipe never goes past the first or last tab", () => {
  assert.equal(swipeTarget({ ...swipe, index: 0, dx: 200, ms: 100 }), null);
  assert.equal(swipeTarget({ ...swipe, index: 2, dx: -200, ms: 100 }), null);
  assert.equal(swipeTarget({ width: 200, index: 0, count: 2, dx: -50, ms: 600 }), 1);
});

test("the panel follows the finger, and resists past the ends", () => {
  assert.equal(swipeOffset(-80, 1, 3), -80);
  assert.equal(swipeOffset(80, 0, 3), 20);
  assert.equal(swipeOffset(-80, 2, 3), -20);
  assert.equal(swipeOffset(-80, 0, 3), -80);
});

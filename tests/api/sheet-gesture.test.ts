import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldDismissSheet } from "../../apps/web/src/components/ui/sheet-gesture";
import { sampleSpring, spring } from "../../apps/web/src/lib/spring";

test("a flick down or a long drag closes the sheet", () => {
  assert.equal(shouldDismissSheet({ moved: 20, speed: 0.8, height: 700 }), true);
  assert.equal(shouldDismissSheet({ moved: 200, speed: 0, height: 700 }), true);
  assert.equal(shouldDismissSheet({ moved: 100, speed: 0, height: 240 }), true);
});

test("a short drag or a flick back up keeps the sheet open", () => {
  assert.equal(shouldDismissSheet({ moved: 60, speed: 0.1, height: 700 }), false);
  assert.equal(shouldDismissSheet({ moved: 400, speed: -0.8, height: 700 }), false);
});

test("a spring without overshoot never passes its target, even when thrown", () => {
  const frames = sampleSpring(spring(300, -6000, 0, 0.36, { overshoot: false }), (y) => Math.abs(y) < 0.5);
  assert.equal(frames[0], 300);
  assert.ok(Math.min(...frames) >= 0, `lowest ${Math.min(...frames)}`);
  assert.ok(frames.length < 60);
});

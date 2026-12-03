import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOADER_DELAY_MS, LOADER_MIN_MS, createLoaderRegistry, planLoader } from '../../apps/mobile/src/hooks/loader-timing';

function simulate(pendingUntil: number, step = 10, end = 2000) {
  let shown = false;
  let shownSince = 0;
  let visibleFrom: number | null = null;
  let visibleTo: number | null = null;
  for (let now = 0; now <= end; now += step) {
    const plan = planLoader({ pending: now < pendingUntil, shown, pendingSince: 0, shownSince, now });
    if (plan.shown && !shown) {
      shownSince = now;
      visibleFrom = now;
    }
    if (!plan.shown && shown) visibleTo = now;
    shown = plan.shown;
  }
  return { visibleFrom, visibleTo };
}

test('a fast answer never shows a loader', () => {
  assert.deepEqual(simulate(LOADER_DELAY_MS - 10), { visibleFrom: null, visibleTo: null });
});

test('a slow answer shows the loader after the delay and keeps it at least the minimum time', () => {
  const { visibleFrom, visibleTo } = simulate(LOADER_DELAY_MS + 50);
  assert.equal(visibleFrom, LOADER_DELAY_MS);
  assert.equal(visibleTo, LOADER_DELAY_MS + LOADER_MIN_MS);
});

test('a long wait hides the loader as soon as the answer arrives', () => {
  const { visibleFrom, visibleTo } = simulate(1500);
  assert.equal(visibleFrom, LOADER_DELAY_MS);
  assert.equal(visibleTo, 1500);
});

test('the plan says when to look again instead of polling', () => {
  assert.deepEqual(planLoader({ pending: true, shown: false, pendingSince: 0, shownSince: 0, now: 100 }), { shown: false, recheckIn: LOADER_DELAY_MS - 100 });
  assert.deepEqual(planLoader({ pending: false, shown: true, pendingSince: 0, shownSince: 400, now: 600 }), { shown: true, recheckIn: LOADER_MIN_MS - 200 });
  assert.deepEqual(planLoader({ pending: false, shown: false, pendingSince: 0, shownSince: 0, now: 600 }), { shown: false, recheckIn: null });
});

test('only the first visible loader on screen draws a spinner, the next takes over when it leaves', () => {
  const registry = createLoaderRegistry();
  registry.enter(1);
  registry.enter(2);
  registry.enter(1);
  assert.equal(registry.first(), 1);
  registry.leave(1);
  assert.equal(registry.first(), 2);
  registry.leave(2);
  registry.leave(2);
  assert.equal(registry.first(), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createTabPress, TAB_PRESS_SETTLE_MS, type Later } from './tab-press';

function harness() {
  const calls: string[] = [];
  const timers: { run: () => void; ms: number; live: boolean }[] = [];
  const later: Later = (run, ms) => {
    const timer = { run, ms, live: true };
    timers.push(timer);
    return () => {
      timer.live = false;
    };
  };
  const flush = () => {
    for (const timer of timers.splice(0)) if (timer.live) timer.run();
  };
  const press = createTabPress<'inicio' | 'clube' | 'jogos'>(
    {
      prepare: (key) => calls.push(`prepare ${key}`),
      commit: (key) => calls.push(`commit ${key}`),
      cancel: (key) => calls.push(`cancel ${key}`),
    },
    later,
  );
  return { calls, timers, flush, press };
}

test('a tap prepares the tab at touch-down and switches at release, with nothing undone in between', () => {
  const { calls, flush, press } = harness();
  press.pressIn('clube');
  assert.deepEqual(calls, ['prepare clube']);
  press.pressOut('clube');
  press.press('clube');
  flush();
  assert.deepEqual(calls, ['prepare clube', 'commit clube'], 'release sends PressOut before Press: the cancel it schedules must never run');
  assert.equal(press.held(), null);
});

test('a finger that slides off the tab cancels the preparation after a short settle', () => {
  const { calls, timers, flush, press } = harness();
  press.pressIn('jogos');
  press.pressOut('jogos');
  assert.deepEqual(calls, ['prepare jogos']);
  assert.equal(timers[0]?.ms, TAB_PRESS_SETTLE_MS);
  flush();
  assert.deepEqual(calls, ['prepare jogos', 'cancel jogos']);
  assert.equal(press.held(), null);
});

test('coming back onto the tab before the settle keeps it prepared without preparing twice', () => {
  const { calls, flush, press } = harness();
  press.pressIn('clube');
  press.pressOut('clube');
  press.pressIn('clube');
  flush();
  assert.deepEqual(calls, ['prepare clube']);
  press.press('clube');
  assert.deepEqual(calls, ['prepare clube', 'commit clube']);
});

test('a hold that opens the tab menu cancels at once and never switches', () => {
  const { calls, flush, press } = harness();
  press.pressIn('inicio');
  press.abort();
  press.pressOut('inicio');
  flush();
  assert.deepEqual(calls, ['prepare inicio', 'cancel inicio']);
});

test('a second finger on another tab undoes the first preparation before preparing its own', () => {
  const { calls, press } = harness();
  press.pressIn('inicio');
  press.pressIn('jogos');
  press.press('jogos');
  assert.deepEqual(calls, ['prepare inicio', 'cancel inicio', 'prepare jogos', 'commit jogos']);
});

test('an activation with no touch-down (screen reader, keyboard) still switches', () => {
  const { calls, press } = harness();
  press.press('clube');
  assert.deepEqual(calls, ['commit clube']);
});

test('a press on another tab than the one held cancels the held one', () => {
  const { calls, press } = harness();
  press.pressIn('inicio');
  press.press('clube');
  assert.deepEqual(calls, ['prepare inicio', 'cancel inicio', 'commit clube']);
});

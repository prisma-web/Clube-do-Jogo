import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FOLD_FACTOR,
  bodyCoverage,
  giantPass,
  giantPresence,
  passOffset,
  sceneMode,
  type SceneInputs,
} from '../../apps/web/src/lib/theme-scene';

const resting: SceneInputs = {
  hidden: false,
  scrolling: false,
  scrollY: 0,
  viewportHeight: 851,
  reduceMotion: false,
  saveData: false,
};

test('the scene runs only at rest near the top of a visible page', () => {
  assert.equal(sceneMode(resting), 'live');
  assert.equal(sceneMode({ ...resting, scrollY: 851 * FOLD_FACTOR }), 'live');
  assert.equal(sceneMode({ ...resting, scrollY: 851 * FOLD_FACTOR + 1 }), 'still');
});

test('hidden tabs, scrolling, reduced motion and data saver all hold the scene still', () => {
  assert.equal(sceneMode({ ...resting, hidden: true }), 'still');
  assert.equal(sceneMode({ ...resting, scrolling: true }), 'still');
  assert.equal(sceneMode({ ...resting, reduceMotion: true }), 'still');
  assert.equal(sceneMode({ ...resting, saveData: true }), 'still');
});

test('a planet pass holds at both ends and moves linearly in between', () => {
  const pass = { holdStart: 0.25, holdEnd: 0.75, from: 100, to: -100 };
  assert.equal(passOffset(0, pass), 100);
  assert.equal(passOffset(0.25, pass), 100);
  assert.equal(passOffset(0.5, pass), 0);
  assert.equal(passOffset(0.75, pass), -100);
  assert.equal(passOffset(1.4, pass), -100);
  assert.equal(passOffset(-1, pass), 100);
});

test('the giant pass matches the CSS keyframes: enters at 130vw and leaves past -45vw minus 110% of its size', () => {
  const pass = giantPass(400, 800);
  assert.equal(pass.from, 520);
  assert.equal(pass.to, -1060);
  assert.equal(pass.holdStart, 0.18);
  assert.equal(pass.holdEnd, 0.73);
});

test('coverage counts only the visible part of the body, and slivers count as absent', () => {
  const frame = { top: 0, size: 200, viewportWidth: 400, viewportHeight: 800 };
  assert.equal(bodyCoverage({ ...frame, left: 0 }), (200 * 200) / (400 * 800));
  assert.equal(bodyCoverage({ ...frame, left: 300 }), (100 * 200) / (400 * 800));
  assert.equal(bodyCoverage({ ...frame, left: 399 }), 0);
  assert.equal(bodyCoverage({ ...frame, left: -500 }), 0);
});

test('giant presence has a floor while visible and saturates at half the screen', () => {
  assert.equal(giantPresence(0), 0);
  assert.equal(giantPresence(0.01), 0.18);
  assert.equal(giantPresence(0.24), 0.5);
  assert.equal(giantPresence(0.9), 1);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLD_FACTOR, sceneMode, type SceneInputs } from '../../apps/web/src/lib/theme-scene';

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

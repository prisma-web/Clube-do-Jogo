import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUICK_DECK_ENTRANCE } from '@clube-do-jogo/domain';
import { advanceDealClock, WARM_OPACITY, DEAL_MAX_STEP_MS, entranceTotal, FRONT_WARM_STEP_MS, frontShowing, flipPose, phase, sideOpacity } from '../../apps/mobile/src/areas/voting/deck/entrance';

const total = entranceTotal(false);

test('the deal clock follows the frame time while frames arrive on time', () => {
  assert.equal(advanceDealClock(0, 16.7, total), 16.7);
  assert.equal(advanceDealClock(500, 8.3, total), 508.3);
});

test('a late frame advances the deal by at most the step cap, so no pose is skipped', () => {
  assert.equal(advanceDealClock(100, 430, total), 100 + DEAL_MAX_STEP_MS);
  assert.equal(advanceDealClock(100, DEAL_MAX_STEP_MS + 1, total), 100 + DEAL_MAX_STEP_MS);
});

test('the deal starts from zero when the clock is still backstage', () => {
  assert.equal(advanceDealClock(-1, 16, total), 16);
  assert.equal(advanceDealClock(-1, null, total), 0);
});

test('the first frame without a previous one does not move the deal', () => {
  assert.equal(advanceDealClock(0, null, total), 0);
  assert.equal(advanceDealClock(0, undefined, total), 0);
  assert.equal(advanceDealClock(40, -5, total), 40);
});

test('the deal clock stops exactly at the end of the timeline', () => {
  assert.equal(advanceDealClock(total - 10, 40, total), total);
  assert.equal(advanceDealClock(total, 16, total), total);
});

test('the timeline ends after the last button enters, or after the short fade with reduced motion', () => {
  assert.equal(total, QUICK_DECK_ENTRANCE.buttonsAt + QUICK_DECK_ENTRANCE.buttonsStagger * 2 + QUICK_DECK_ENTRANCE.buttonsDuration);
  assert.equal(entranceTotal(true), QUICK_DECK_ENTRANCE.reducedDuration);
});

test('the pile shows its back until the flip passes the edge and its front after', () => {
  const before = flipPose(phase(QUICK_DECK_ENTRANCE.flipAt - 1, QUICK_DECK_ENTRANCE.flipAt, QUICK_DECK_ENTRANCE.flipDuration));
  const after = flipPose(phase(QUICK_DECK_ENTRANCE.flipAt + QUICK_DECK_ENTRANCE.flipDuration, QUICK_DECK_ENTRANCE.flipAt, QUICK_DECK_ENTRANCE.flipDuration));
  assert.equal(frontShowing(before.angle), false);
  assert.equal(frontShowing(after.angle), true);
  assert.equal(after.angle, 0);
});

test('during the deal the fronts warm up one by one, top card first, before the flip', () => {
  assert.equal(sideOpacity(0, 0, 'front', false), WARM_OPACITY);
  assert.equal(sideOpacity(0, 1, 'front', false), 0);
  assert.equal(sideOpacity(FRONT_WARM_STEP_MS, 1, 'front', false), WARM_OPACITY);
  assert.ok(FRONT_WARM_STEP_MS * (QUICK_DECK_ENTRANCE.maxCards - 1) < QUICK_DECK_ENTRANCE.flipAt);
});

test('the side facing the viewer is fully opaque and the hidden back disappears', () => {
  assert.equal(sideOpacity(300, 2, 'back', true), 1);
  assert.equal(sideOpacity(1000, 2, 'front', true), 1);
  assert.equal(sideOpacity(1000, 2, 'back', false), 0);
});

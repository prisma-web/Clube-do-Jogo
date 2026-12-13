import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DECK_STYLE, DECK_TIMELINE as QUICK_DECK_ENTRANCE } from '../../apps/mobile/src/areas/voting/deck/style';
import { advanceDealClock, DEAL_MAX_STEP_MS, entranceTotal, frontShowing, flipPose, phase, riseDrop } from '../../apps/mobile/src/areas/voting/deck/entrance';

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

test('the cards peek up and crouch before they rise, and the deal starts from the crouch', () => {
  const { hidden, crouch } = DECK_STYLE.charge;
  const { chargeAt, dealStart } = QUICK_DECK_ENTRANCE;
  assert.equal(riseDrop(chargeAt), hidden);
  assert.equal(riseDrop(chargeAt + (dealStart - chargeAt) * 0.75), 0);
  assert.equal(riseDrop(dealStart), crouch);
  assert.equal(riseDrop(dealStart + 500), crouch);
});

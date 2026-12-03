import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DISMISS_MIN_SCALE,
  DOUBLE_TAP_ZOOM,
  PAGE_GAP,
  clampPan,
  dismissProgress,
  doubleTapTarget,
  galleryCounter,
  pageStride,
  pagerDrag,
  pagerTarget,
  pinchPan,
  shouldDismiss,
} from '../../apps/mobile/src/features/media/gallery-zoom';

const width = 400;

test('pager follows the finger and resists only past the first and last image', () => {
  assert.equal(pageStride(width), width + PAGE_GAP);
  assert.equal(pagerDrag(-90, 2, 5), -90);
  assert.equal(pagerDrag(90, 2, 5), 90);
  assert.equal(pagerDrag(90, 0, 5), 30, 'dragging back from the first image moves a third');
  assert.equal(pagerDrag(-90, 4, 5), -30, 'dragging forward from the last image moves a third');
  assert.equal(pagerDrag(-90, 0, 5), -90);
});

test('pager commits past 22% of the width or on a fling in the same direction', () => {
  assert.equal(pagerTarget(2, 5, -0.21 * width, 0, width), 2);
  assert.equal(pagerTarget(2, 5, -0.23 * width, 0, width), 3);
  assert.equal(pagerTarget(2, 5, 0.23 * width, 0, width), 1);
  assert.equal(pagerTarget(2, 5, -20, -600, width), 3, 'a quick flick pages');
  assert.equal(pagerTarget(2, 5, -20, 600, width), 2, 'a fling against the drag does not');
  assert.equal(pagerTarget(2, 5, -20, -300, width), 2, 'a slow short drag settles back');
  assert.equal(pagerTarget(4, 5, -0.5 * width, -900, width), 4, 'never past the last image');
  assert.equal(pagerTarget(0, 5, 0.5 * width, 900, width), 0, 'never before the first image');
});

test('pinch keeps the image point under the fingers', () => {
  const pan = pinchPan({ x: 0, y: 0 }, 1, { x: 100, y: -50 }, { x: 100, y: -50 }, 2);
  assert.deepEqual(pan, { x: -100, y: 50 });
  const imagePoint = { x: (100 - pan.x) / 2, y: (-50 - pan.y) / 2 };
  assert.deepEqual(imagePoint, { x: 100, y: -50 });
  const moved = pinchPan({ x: -100, y: 50 }, 2, { x: 100, y: -50 }, { x: 120, y: -50 }, 2);
  assert.deepEqual(moved, { x: -80, y: 50 }, 'moving both fingers pans');
});

test('double tap zooms 2.5x at the tapped point, and again fits', () => {
  const viewport = { width: 400, height: 800 };
  const landscape = { width: 1600, height: 900 };
  const zoomed = doubleTapTarget({ x: 100, y: 0 }, 1, viewport, landscape);
  assert.equal(zoomed.zoom, DOUBLE_TAP_ZOOM);
  assert.deepEqual(zoomed.pan, { x: -150, y: 0 });
  const nearEdge = doubleTapTarget({ x: 199, y: 300 }, 1, viewport, landscape);
  assert.deepEqual(nearEdge.pan, clampPan({ x: -298.5, y: -450 }, DOUBLE_TAP_ZOOM, viewport, landscape), 'kept inside the picture');
  assert.deepEqual(doubleTapTarget({ x: 50, y: 50 }, 2.5, viewport, landscape), { zoom: 1, pan: { x: 0, y: 0 } });
});

test('pull down fades the backdrop, shrinks the picture to 0.75 and closes past 110 px or on a fling', () => {
  assert.deepEqual(dismissProgress(0, 800), { backdrop: 1, scale: 1 });
  assert.equal(dismissProgress(250, 800).backdrop, 0.5);
  assert.equal(dismissProgress(-250, 800).backdrop, 0.5);
  assert.equal(dismissProgress(2000, 800).scale, DISMISS_MIN_SCALE);
  assert.equal(dismissProgress(2000, 800).backdrop, 0);
  assert.equal(shouldDismiss(100, 0), false);
  assert.equal(shouldDismiss(120, 0), true);
  assert.equal(shouldDismiss(40, 700), true);
  assert.equal(shouldDismiss(40, -700), false, 'a fling back up cancels');
});

test('counter reads "3 de 12"', () => {
  assert.equal(galleryCounter(2, 12), '3 de 12');
});

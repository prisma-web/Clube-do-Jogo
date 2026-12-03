import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NOTE_THUMB_FALLBACK_RATIO,
  noteImageCaption,
  noteImages,
  noteThumbRatio,
} from '../../apps/web/src/components/notes/note-media';
import { carriedSpeed, dismissFrame, isDoubleTap, swipeTarget, verticalRelease } from '../../apps/web/src/components/viewer-gestures';
import { thumbnailFlight } from '../../apps/web/src/components/viewer-thumbnail';

test('note thumbnails keep the picture shape inside 0.6 to 1.8', () => {
  assert.equal(noteThumbRatio(1080, 2400), 0.6);
  assert.equal(noteThumbRatio(4000, 1000), 1.8);
  assert.equal(noteThumbRatio(1600, 1000), 1.6);
  assert.equal(noteThumbRatio(1000, 1000), 1);
  assert.equal(noteThumbRatio(0, 0), NOTE_THUMB_FALLBACK_RATIO);
});

test('the note viewer walks every note image in order and starts at the tapped note, even with duplicate pictures', () => {
  const same = 'data:image/webp;base64,AAAA';
  const set = noteImages([
    { id: 'c', createdAt: '2026-11-03T10:00:00Z', imageDataUrl: same },
    { id: 'a', createdAt: '2026-11-01T10:00:00Z', imageDataUrl: same },
    { id: 'b', createdAt: '2026-11-02T10:00:00Z' },
    { id: 'd', createdAt: '2026-11-04T10:00:00Z', imageDataUrl: 'data:image/webp;base64,BBBB' },
  ]);
  assert.deepEqual(set.noteIds, ['a', 'c', 'd']);
  assert.deepEqual(set.images, [same, same, 'data:image/webp;base64,BBBB']);
  assert.equal(set.indexOf('c'), 1);
  assert.equal(set.indexOf('d'), 2);
  assert.equal(set.indexOf('b'), -1);
});

test('the viewer caption names the note day and time', () => {
  const now = new Date(2026, 11, 2, 18, 0);
  assert.match(noteImageCaption(new Date(2026, 11, 2, 9, 5).toISOString(), now), /^Na anotação de hoje, 09:05$/);
  assert.match(noteImageCaption(new Date(2026, 11, 1, 21, 30).toISOString(), now), /^Na anotação de ontem, 21:30$/);
  assert.match(noteImageCaption(new Date(2026, 10, 5, 8, 0).toISOString(), now), /^Na anotação de 5 de novembro, 08:00$/);
});

test('a swipe commits past 22% of the width or 0.45 px/ms', () => {
  assert.equal(swipeTarget(-0.23 * 400, 0, 400), 1);
  assert.equal(swipeTarget(0.23 * 400, 0, 400), -1);
  assert.equal(swipeTarget(-0.2 * 400, 0, 400), 0);
  assert.equal(swipeTarget(-20, -0.5, 400), 1);
  assert.equal(swipeTarget(-20, -0.4, 400), 0);
  assert.equal(swipeTarget(-200, 0.3, 400), 0);
});

test('pulling down closes past 110 px or 0.55 px/ms, pulling up past 70 px shows the bars', () => {
  assert.equal(verticalRelease(111, 0), 'close');
  assert.equal(verticalRelease(100, 0), 'rest');
  assert.equal(verticalRelease(30, 0.6), 'close');
  assert.equal(verticalRelease(120, -0.3), 'rest');
  assert.equal(verticalRelease(-71, 0), 'info');
  assert.equal(verticalRelease(-60, 0), 'rest');
});

test('a second tap within 260 ms and 40 px is a double tap', () => {
  const first = { t: 1000, x: 100, y: 100 };
  assert.equal(isDoubleTap(first, { t: 1200, x: 120, y: 110 }), true);
  assert.equal(isDoubleTap(first, { t: 1270, x: 100, y: 100 }), false);
  assert.equal(isDoubleTap(first, { t: 1100, x: 160, y: 100 }), false);
  assert.equal(isDoubleTap(null, first), false);
});

test('the image lands exactly on its thumbnail, cropped like object-fit: cover', () => {
  const stage = { width: 400, height: 800 };
  const flight = thumbnailFlight({ width: 1600, height: 800 }, stage, stage, { left: 20, top: 500, width: 100, height: 100 }, 10);
  assert.deepEqual(flight, { x: -130, y: 150, scale: 0.5, crop: { x: 100, y: 0, radius: 20 } });
});

test('the dragged image keeps the grabbed point under the finger while it shrinks', () => {
  const grab = { x: 100, y: -40 };
  const frame = dismissFrame(30, 180, grab, 800);
  assert.equal(frame.scale, 0.875);
  assert.equal(frame.x + grab.x * frame.scale, grab.x + 30);
  assert.equal(frame.y + grab.y * frame.scale, grab.y + 180);
});

test('the release speed is carried without overshooting the target', () => {
  assert.equal(carriedSpeed(1000, 10), 160);
  assert.equal(carriedSpeed(-1000, -10), -160);
  assert.equal(carriedSpeed(500, 300), 500);
  assert.equal(carriedSpeed(5000, -100), 1200);
});

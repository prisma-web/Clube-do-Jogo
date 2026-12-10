import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NOTE_THUMB_FALLBACK_RATIO,
  noteImageCaption,
  noteImages,
  noteThumbRatio,
} from '@clube-do-jogo/domain';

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

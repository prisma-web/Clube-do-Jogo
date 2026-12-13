import assert from 'node:assert/strict';
import test from 'node:test';
import { imageBytesProblem, mediaImageLabels } from './media-image';
import { noteImageLabels } from './image-encoding';
import { checkNoteImage, hasNoteImage, isNoteImageKey, NOTE_IMAGE, noteImageKey, noteImageKeyOwnedBy, noteImageKeys, noteImageSource } from './note-image';

const USER = '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
const SHA = 'ab'.repeat(32);

function png(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

function gif(width: number, height: number, size = 16) {
  const bytes = new Uint8Array(size);
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, width & 0xff, width >> 8, height & 0xff, height >> 8]);
  return bytes;
}

test('note image keys live in the author folder and name the content hash', () => {
  const key = noteImageKey(USER, SHA, 'image/jpeg');
  assert.equal(key, `notes/${USER}/${SHA}.jpg`);
  assert.equal(noteImageKey(USER, SHA, 'image/gif'), `notes/${USER}/${SHA}.gif`);
  assert.equal(isNoteImageKey(key), true);
  assert.equal(noteImageKeyOwnedBy(key, USER), true);
  assert.equal(noteImageKeyOwnedBy(key, USER.replace('0d3f', '1d3f')), false);
});

test('anything but the exact key syntax is refused', () => {
  for (const bad of [
    `notes/${USER}/../${USER}/${SHA}.jpg`,
    `notes/${USER}/${SHA}.svg`,
    `notes/${USER}/${SHA.toUpperCase()}.jpg`,
    `notes/${USER.toUpperCase()}/${SHA}.jpg`,
    `/notes/${USER}/${SHA}.jpg`,
    `notes/${USER}/${SHA}.jpg\n`,
    `avatars/${USER}/${SHA}.jpg`,
    42,
    null,
  ]) assert.equal(isNoteImageKey(bad), false, String(bad));
  assert.equal(noteImageKeyOwnedBy(`notes/${USER}/../x/${SHA}.jpg`, USER), false);
});

test('the server check reads the type from the bytes and keeps the note limits', () => {
  assert.deepEqual(checkNoteImage(png(1600, 900)), { type: 'image/png' });
  assert.deepEqual(checkNoteImage(png(1601, 900)), { problem: 'A imagem passou de 1600 px. Escolha outra imagem.' });
  assert.deepEqual(checkNoteImage(new Uint8Array()), { problem: mediaImageLabels.empty });
  assert.deepEqual(checkNoteImage(new Uint8Array([1, 2, 3, 4])), { problem: noteImageLabels.wrongType });
  const huge = png(10, 10);
  const padded = new Uint8Array(NOTE_IMAGE.maxBytes + 1);
  padded.set(huge);
  assert.deepEqual(checkNoteImage(padded), { problem: imageBytesProblem(NOTE_IMAGE) });
});

test('GIFs keep their own size rule and any dimensions', () => {
  assert.deepEqual(checkNoteImage(gif(4000, 3000)), { type: 'image/gif' });
  assert.deepEqual(checkNoteImage(gif(0, 10)), { problem: noteImageLabels.wrongType });
  assert.deepEqual(checkNoteImage(gif(10, 10, 1_000_001)), { problem: noteImageLabels.gifTooLarge });
});

test('a note shows its data URL, or the signed URL of its key once resolved', () => {
  const key = noteImageKey(USER, SHA, 'image/webp');
  const urls = new Map([[key, 'https://signed.example/x']]);
  assert.equal(noteImageSource({ imageDataUrl: 'data:image/png;base64,AA' }, urls), 'data:image/png;base64,AA');
  assert.equal(noteImageSource({ imageKey: key }, urls), 'https://signed.example/x');
  assert.equal(noteImageSource({ imageKey: key }), undefined);
  assert.equal(hasNoteImage({ imageKey: key }), true);
  assert.equal(hasNoteImage({}), false);
  assert.deepEqual(noteImageKeys([{ imageKey: key }, { imageKey: key }, { imageDataUrl: 'data:x' }, {}]), [key]);
});

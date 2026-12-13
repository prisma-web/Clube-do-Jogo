import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { imageBytesProblem, mediaImageLabels } from './media-image';
import { noteImageLabels } from './image-encoding';
import { checkNoteImage, hasNoteImage, isNoteImageKey, NOTE_IMAGE, noteImageKey, noteImageKeyFromDataUrl, noteImageKeyOwnedBy, noteImageKeys, noteImageSource, sameNoteImage } from './note-image';
import { sha256Hex } from './sha256';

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

const NOTE_IMAGE_SAMPLES = {
  png: 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWM4wSV3gkuOAUIBABz2A8H7mMe9AAAAAElFTkSuQmCC',
  jpeg: '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCYABlqf//Z',
  webp: 'UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoCAAIAAUAmJaACdLoAA5gA/vWJH+N5vNa1v/37S/8Cd/8Cd/0MAAAA',
  gif: 'R0lGODlhAgACAIAAAExpccgKHiH5BAUAAAAALAAAAAACAAIAAAICjFMAOw==',
} as const;

const EXTENSION = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif' } as const;

test('the pure SHA-256 matches node:crypto on every padding boundary and on a 1 MiB image', () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 1_048_576]) {
    const bytes = randomBytes(size);
    assert.equal(sha256Hex(bytes), createHash('sha256').update(bytes).digest('hex'), `size ${size}`);
  }
});

test('a data URL names the same key the upload and the migration store it under', () => {
  for (const [format, base64] of Object.entries(NOTE_IMAGE_SAMPLES) as Array<[keyof typeof NOTE_IMAGE_SAMPLES, string]>) {
    const bytes = Buffer.from(base64, 'base64');
    const expected = `notes/${USER}/${createHash('sha256').update(bytes).digest('hex')}.${EXTENSION[format]}`;
    assert.equal(noteImageKeyFromDataUrl(USER, `data:image/${format};base64,${base64}`), expected, format);
  }
  assert.equal(noteImageKeyFromDataUrl(USER, 'data:image/png;base64,AAAA'), null);
  assert.equal(noteImageKeyFromDataUrl(USER, 'https://example.com/x.png'), null);
  assert.equal(noteImageKeyFromDataUrl('not-a-user', `data:image/png;base64,${NOTE_IMAGE_SAMPLES.png}`), null);
});

test('a legacy data URL and the key it was moved to are the same image; other bytes are not', () => {
  const dataUrl = (format: keyof typeof NOTE_IMAGE_SAMPLES) => `data:image/${format};base64,${NOTE_IMAGE_SAMPLES[format]}`;
  for (const format of Object.keys(NOTE_IMAGE_SAMPLES) as Array<keyof typeof NOTE_IMAGE_SAMPLES>) {
    const key = noteImageKeyFromDataUrl(USER, dataUrl(format))!;
    assert.equal(sameNoteImage({ userId: USER, imageDataUrl: dataUrl(format) }, { userId: USER, imageKey: key }), true, format);
    assert.equal(sameNoteImage({ userId: USER, imageKey: key }, { userId: USER, imageDataUrl: dataUrl(format) }), true, format);
    const other = format === 'png' ? 'gif' : 'png';
    assert.equal(sameNoteImage({ userId: USER, imageDataUrl: dataUrl(other) }, { userId: USER, imageKey: key }), false, `${other} vs ${format}`);
  }
  const key = noteImageKeyFromDataUrl(USER, dataUrl('png'))!;
  assert.equal(sameNoteImage({ userId: USER, imageKey: key }, { userId: USER, imageKey: key }), true);
  assert.equal(sameNoteImage({ userId: USER }, { userId: USER }), true);
  assert.equal(sameNoteImage({ userId: USER }, { userId: USER, imageKey: key }), false);
  assert.equal(sameNoteImage({ userId: USER, imageDataUrl: dataUrl('png') }, { userId: USER, imageDataUrl: dataUrl('gif') }), false);
  assert.equal(sameNoteImage({ userId: USER, imageDataUrl: dataUrl('png') }, { userId: USER.replace('0d3f', '1d3f'), imageKey: key }), false);
});

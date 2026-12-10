import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTE_IMAGE_ENCODER_HTML, noteImageEncodeCall } from '../../apps/mobile-next/src/areas/games/notes/note-image';

test('a note image is encoded whole with the default settings', () => {
  assert.equal(noteImageEncodeCall('job-1', 'data:image/png;base64,x'), 'window.encodeNoteImage("job-1", "data:image/png;base64,x");true;');
});

test('a cover is encoded from the framed share of the image', () => {
  const call = noteImageEncodeCall('job-2', 'data:image/jpeg;base64,x', { encodings: [[400, 0.84]], target: 600_000, area: { x: 0.125, y: 0, width: 0.75, height: 1 } });
  assert.equal(call, 'window.encodeNoteImage("job-2", "data:image/jpeg;base64,x", [[400,0.84]], 600000, {"x":0.125,"y":0,"width":0.75,"height":1});true;');
  assert.match(NOTE_IMAGE_ENCODER_HTML, /context\.drawImage\(image, part\.x, part\.y, part\.width, part\.height, 0, 0, canvas\.width, canvas\.height\)/);
});

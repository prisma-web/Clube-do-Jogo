import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NOTE_IMAGE_ENCODER_HTML,
  NOTE_IMAGE_MESSAGES,
  NOTE_IMAGE_TARGET_LENGTH,
  noteImageEncodeCall,
  parseNoteImageEncoderMessage,
  planNoteImage,
  settleNoteImage,
} from '../../apps/mobile/src/features/notes/note-image';
import { createQueue, enqueue, markRejected, parseQueue, serializeQueue, withoutImage, type PendingLocalNote } from '../../apps/mobile/src/state/notes-queue';

const base64Of = (chars: number) => 'A'.repeat(chars);

test('small images within 1600 px are stored as picked; large ones go to the encoder', () => {
  const small = planNoteImage({ base64: base64Of(1000), mimeType: 'image/jpeg', width: 1200, height: 900, fileSize: 750 });
  assert.equal(small.kind, 'ready');
  assert.equal(small.kind === 'ready' && small.dataUrl.startsWith('data:image/jpeg;base64,'), true);

  const wide = planNoteImage({ base64: base64Of(1000), mimeType: 'image/png', width: 4032, height: 3024 });
  assert.equal(wide.kind, 'encode');
  assert.equal(wide.kind === 'encode' && wide.fallback?.startsWith('data:image/png;base64,'), true);

  const heavy = planNoteImage({ base64: base64Of(4_000_000), mimeType: 'image/jpeg', width: 1500, height: 1000 });
  assert.equal(heavy.kind, 'encode');
  assert.equal(heavy.kind === 'encode' && heavy.fallback, null);

  // HEIC (or any type the server does not accept) is always re-encoded.
  const heic = planNoteImage({ base64: base64Of(1000), mimeType: 'image/heic', width: 800, height: 600 });
  assert.equal(heic.kind === 'encode' && heic.fallback, null);
});

test('limits and unreadable picks are explained in Portuguese', () => {
  assert.deepEqual(planNoteImage({ base64: null }), { kind: 'error', message: NOTE_IMAGE_MESSAGES.unreadable });
  assert.deepEqual(planNoteImage({ base64: base64Of(10), fileSize: 26_000_000 }), { kind: 'error', message: NOTE_IMAGE_MESSAGES.sourceTooLarge });
  assert.equal(planNoteImage({ base64: base64Of(1000), mimeType: 'image/gif', fileSize: 750 }).kind, 'ready');
  assert.deepEqual(planNoteImage({ base64: base64Of(2_000_000), mimeType: 'image/gif' }), { kind: 'error', message: NOTE_IMAGE_MESSAGES.gifTooLarge });
});

test('the smallest storable result wins; nothing storable is an error, never an oversized save', () => {
  const plan = { kind: 'encode' as const, source: 'data:image/png;base64,AAAA', fallback: `data:image/png;base64,${base64Of(5000)}` };
  assert.deepEqual(settleNoteImage(plan, 'data:image/webp;base64,BBBB'), { kind: 'ready', dataUrl: 'data:image/webp;base64,BBBB' });
  assert.deepEqual(settleNoteImage(plan, null), { kind: 'ready', dataUrl: plan.fallback });
  const tooBig = `data:image/jpeg;base64,${base64Of(NOTE_IMAGE_TARGET_LENGTH)}`;
  assert.deepEqual(settleNoteImage({ ...plan, fallback: null }, tooBig), { kind: 'error', message: NOTE_IMAGE_MESSAGES.notReduced });
  assert.deepEqual(settleNoteImage({ ...plan, fallback: null }, 'data:image/png;base64,'.replace('png', 'svg+xml')), { kind: 'error', message: NOTE_IMAGE_MESSAGES.notReduced });
});

test('encoder page protocol: one injected call per job, messages parsed defensively', () => {
  assert.match(NOTE_IMAGE_ENCODER_HTML, /window\.encodeNoteImage = function/);
  assert.match(NOTE_IMAGE_ENCODER_HTML, /\[\[1600,0\.82\]/);
  assert.equal(noteImageEncodeCall('job-1', 'data:image/png;base64,"x'), 'window.encodeNoteImage("job-1", "data:image/png;base64,\\"x");true;');
  assert.deepEqual(parseNoteImageEncoderMessage('{"type":"ready"}'), { type: 'ready' });
  assert.deepEqual(parseNoteImageEncoderMessage('{"type":"result","id":"job-1","dataUrl":"data:image/webp;base64,AA"}'),
    { type: 'result', id: 'job-1', dataUrl: 'data:image/webp;base64,AA', error: undefined });
  assert.equal(parseNoteImageEncoderMessage('not json'), null);
  assert.equal(parseNoteImageEncoderMessage('{"type":"result"}'), null);
});

function pending(id: string, body: string, image?: string): PendingLocalNote {
  return {
    note: { id, userId: 'user-1', gameId: 'game-1', body, imageDataUrl: image, createdAt: '2026-11-20T12:00:00.000Z', updatedAt: '2026-11-20T12:00:00.000Z' },
    origin: 'create',
    generation: 0,
  };
}

test('a note refused for its image stays queued, survives a restart and can go out without the image', () => {
  const queue = markRejected(enqueue(createQueue(), pending('note-1', 'texto', 'data:image/png;base64,AAAA')), 'note-1', 'A imagem é grande demais.');
  const entry = queue.get('note-1')!;
  assert.equal(entry.rejectedReason, 'A imagem é grande demais.');
  assert.equal(entry.note.imageDataUrl, 'data:image/png;base64,AAAA');

  const restored = parseQueue(serializeQueue(queue)).queue.get('note-1')!;
  assert.equal(restored.rejectedReason, 'A imagem é grande demais.');

  const retried = withoutImage(restored)!;
  assert.equal(retried.rejectedReason, undefined);
  assert.equal('imageDataUrl' in retried.note, false);
  assert.equal(retried.note.body, 'texto');
  assert.equal(withoutImage(pending('note-2', '   ', 'data:image/png;base64,AAAA')), null);
});

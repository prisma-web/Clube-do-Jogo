import assert from 'node:assert/strict';
import test from 'node:test';
import { noteImageKeyFromDataUrl } from './note-image';
import {
  alignNoteImage,
  buildNotesSyncResult,
  noteConflictResolutions,
  noteFingerprint,
  noteSemanticFingerprint,
  notesMatch,
  toNoteConflict,
  type NoteSyncOutcome,
} from './notes-sync';
import type { LocalNote } from './types';

function note(id: string, patch: Partial<LocalNote> = {}): LocalNote {
  return {
    id,
    userId: 'user-a',
    gameId: 'game-a',
    body: 'Zerei o primeiro chefe',
    createdAt: '2026-09-01T10:00:00.000Z',
    updatedAt: '2026-09-01T10:00:00.000Z',
    ...patch,
  };
}

test('fingerprint keeps the exact v1 values already stored in browsers', () => {
  assert.equal(noteFingerprint(note('note-1')), 'v1:d1010c2516df6bc1:112');
  assert.equal(noteFingerprint(note('note-1', { imageDataUrl: 'data:image/png;base64,AAAA' })), 'v1:d32da03f122f2833:136');
  assert.equal(noteFingerprint(note('note-1', { body: 'Ação ✓' })), 'v1:b30dd44456604388:96');
  assert.equal(noteFingerprint(note('note-1', { body: '' })), 'v1:7ea6f49d3f4f4781:90');
});

test('fingerprint normalizes equivalent timestamps and keeps unparsable ones verbatim', () => {
  const offset = note('note-1', { createdAt: '2026-09-01T07:00:00-03:00', updatedAt: '2026-09-01T10:00:00Z' });
  assert.equal(noteFingerprint(offset), noteFingerprint(note('note-1')));
  assert.equal(noteFingerprint(note('note-1', { updatedAt: 'não é data' })), 'v1:ccb114e9c9f9173d:98');
  assert.notEqual(noteFingerprint(note('note-1', { updatedAt: 'não é data' })), noteFingerprint(note('note-1', { updatedAt: 'outra coisa' })));
});

test('fingerprint changes with every field that a sync must notice', () => {
  const base = note('note-1');
  const variants: LocalNote[] = [
    note('note-2'),
    note('note-1', { userId: 'user-b' }),
    note('note-1', { gameId: 'game-b' }),
    note('note-1', { body: 'Zerei o segundo chefe' }),
    note('note-1', { imageDataUrl: 'data:image/png;base64,AAAA' }),
    note('note-1', { imageKey: `notes/user-a/${'a'.repeat(64)}.webp` }),
    note('note-1', { createdAt: '2026-09-02T10:00:00.000Z' }),
    note('note-1', { updatedAt: '2026-09-02T10:00:00.000Z' }),
  ];
  for (const variant of variants) assert.notEqual(noteFingerprint(variant), noteFingerprint(base));
});

test('notes match only when their fingerprints match', () => {
  assert.equal(notesMatch(note('note-1'), note('note-1', { updatedAt: '2026-09-01T10:00:00Z' })), true);
  assert.equal(notesMatch(note('note-1'), note('note-1', { body: 'outra' })), false);
});

test('a note moved from its data URL to the key of the same bytes still matches; other bytes do not', () => {
  const userId = '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
  const gif = 'data:image/gif;base64,R0lGODlhAgACAIAAAExpccgKHiH5BAUAAAAALAAAAAACAAIAAAICjFMAOw==';
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWM4wSV3gkuOAUIBABz2A8H7mMe9AAAAAElFTkSuQmCC';
  const legacy = note('note-1', { userId, imageDataUrl: gif });
  const moved = note('note-1', { userId, imageKey: noteImageKeyFromDataUrl(userId, gif)! });
  assert.equal(notesMatch(legacy, moved), true);
  assert.equal(notesMatch(moved, legacy), true);
  assert.equal(noteSemanticFingerprint(legacy), noteSemanticFingerprint(moved));
  assert.notEqual(noteSemanticFingerprint(note('note-1', { userId })), noteSemanticFingerprint(moved));
  assert.notEqual(noteSemanticFingerprint(note('note-1', { userId, imageDataUrl: png })), noteSemanticFingerprint(moved));
  assert.equal(noteImageKeyFromDataUrl(userId, gif.slice(0, -1)), null);
  assert.equal(noteFingerprint(alignNoteImage(moved, legacy)), noteFingerprint(legacy));
  assert.equal(notesMatch(note('note-1', { userId, imageDataUrl: png }), moved), false);
  assert.equal(notesMatch(note('note-1', { userId, imageDataUrl: gif, body: 'outra' }), moved), false);
  assert.equal(alignNoteImage(note('note-1', { userId, imageDataUrl: png }), moved).imageDataUrl, png);
});

test('a remote deletion offers restore or accept; every other conflict offers local or remote', () => {
  assert.deepEqual(noteConflictResolutions('remote-deleted'), ['restore-local', 'accept-remote-deletion']);
  assert.deepEqual(noteConflictResolutions('both-changed'), ['use-local', 'use-remote']);
  assert.deepEqual(noteConflictResolutions('different-without-baseline'), ['use-local', 'use-remote']);
});

test('a conflict carries both versions and the resolutions of its kind', () => {
  const local = note('note-1', { body: 'local' });
  const remote = note('note-1', { body: 'servidor' });
  assert.deepEqual(toNoteConflict(local, 'both-changed', remote), {
    noteId: 'note-1',
    kind: 'both-changed',
    local,
    remote,
    resolutions: ['use-local', 'use-remote'],
  });
  assert.deepEqual(toNoteConflict(local, 'remote-deleted'), {
    noteId: 'note-1',
    kind: 'remote-deleted',
    local,
    remote: undefined,
    resolutions: ['restore-local', 'accept-remote-deletion'],
  });
});

test('an empty sync has zero counts and no notes', () => {
  assert.deepEqual(buildNotesSyncResult([]), {
    notes: [],
    items: [],
    conflicts: [],
    summary: { total: 0, pending: 0, synced: 0, conflicts: 0, errors: 0 },
    remoteReadError: undefined,
  });
});

test('the sync result counts every status, orders notes by creation and keeps item order', () => {
  const newer = note('newer', { createdAt: '2026-09-03T10:00:00.000Z' });
  const older = note('older', { createdAt: '2026-09-01T10:00:00.000Z' });
  const middle = note('middle', { createdAt: '2026-09-02T10:00:00.000Z' });
  const conflict = toNoteConflict(middle, 'both-changed', note('middle', { body: 'servidor' }));
  const outcomes: NoteSyncOutcome[] = [
    { note: newer, item: { noteId: 'newer', status: 'synced', source: 'both' } },
    { item: { noteId: 'accepted', status: 'synced', source: 'local' } },
    { note: older, item: { noteId: 'older', status: 'pending', source: 'local', error: 'Sem conexão.' } },
    { note: middle, item: { noteId: 'middle', status: 'conflict', source: 'both' }, conflict },
    { item: { noteId: 'outside', status: 'error', source: 'remote', error: 'fora do jogo' } },
  ];
  const result = buildNotesSyncResult(outcomes);
  assert.deepEqual(result.notes.map(item => item.id), ['older', 'middle', 'newer']);
  assert.deepEqual(result.items.map(item => item.noteId), ['newer', 'accepted', 'older', 'middle', 'outside']);
  assert.deepEqual(result.conflicts, [conflict]);
  assert.deepEqual(result.summary, { total: 5, pending: 1, synced: 2, conflicts: 1, errors: 1 });
  assert.equal(result.remoteReadError, undefined);
});

test('a failed remote read is reported alongside the local outcomes', () => {
  const local = note('note-1');
  const result = buildNotesSyncResult(
    [{ note: local, item: { noteId: 'note-1', status: 'error', source: 'local', error: 'Sem conexão.' } }],
    'Sem conexão.',
  );
  assert.equal(result.remoteReadError, 'Sem conexão.');
  assert.deepEqual(result.summary, { total: 1, pending: 0, synced: 0, conflicts: 0, errors: 1 });
  assert.deepEqual(result.notes, [local]);
});

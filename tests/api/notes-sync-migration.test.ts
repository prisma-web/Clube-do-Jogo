import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { LocalNote } from '@clube-do-jogo/domain';
import type { NoteSyncMetadata } from '../../apps/web/src/lib/local-notes';
import {
  syncNotes,
  writeNote,
  type NotesLocalStore,
  type NotesRemoteStore,
  type NotesSyncContext,
} from '../../apps/web/src/lib/notes-sync';

const OWNER: NotesSyncContext = {
  userId: '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f',
  gameId: 'game-sync-migration',
};
const GIF_B64 = 'R0lGODlhAgACAIAAAExpccgKHiH5BAUAAAAALAAAAAACAAIAAAICjFMAOw==';
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWM4wSV3gkuOAUIBABz2A8H7mMe9AAAAAElFTkSuQmCC';
const GIF_URL = `data:image/gif;base64,${GIF_B64}`;
const PNG_URL = `data:image/png;base64,${PNG_B64}`;
const keyOf = (base64: string, ext: string) =>
  `notes/${OWNER.userId}/${createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex')}.${ext}`;
const GIF_KEY = keyOf(GIF_B64, 'gif');
const PNG_KEY = keyOf(PNG_B64, 'png');
const now = () => '2026-09-10T10:00:00.000Z';

function migrateNote(note: LocalNote, imageKey: string): LocalNote {
  const moved: LocalNote = { ...note, imageKey };
  delete moved.imageDataUrl;
  return moved;
}

function makeStores(initial: LocalNote[]) {
  const localNotes = new Map(initial.map((n) => [n.id, { ...n }]));
  const localMeta = new Map<string, NoteSyncMetadata>();
  const remoteNotes = new Map(initial.map((n) => [n.id, { ...n }]));
  let failWrites: Error | undefined;
  let updates = 0;

  const local: NotesLocalStore = {
    listNotes: async () => [...localNotes.values()].map((n) => ({ ...n })),
    saveNote: async (note) => { localNotes.set(note.id, { ...note }); },
    listMetadata: async () => [...localMeta.values()].map((m) => ({ ...m })),
    getMetadata: async (_u, id) => {
      const found = localMeta.get(id);
      return found ? { ...found } : undefined;
    },
    saveMetadata: async (meta) => { localMeta.set(meta.noteId, { ...meta }); },
    forget: async (_u, id) => {
      localNotes.delete(id);
      localMeta.delete(id);
    },
  };

  const remote: NotesRemoteStore = {
    list: async () => [...remoteNotes.values()].map((n) => ({ ...n })),
    get: async (_c, id) => {
      const found = remoteNotes.get(id);
      return found ? { ...found } : null;
    },
    insert: async (note) => {
      if (failWrites) throw failWrites;
      remoteNotes.set(note.id, { ...note });
      return { ...note };
    },
    update: async (note, expectedUpdatedAt) => {
      if (failWrites) throw failWrites;
      updates += 1;
      const current = remoteNotes.get(note.id);
      if (!current || current.updatedAt !== expectedUpdatedAt) return null;
      remoteNotes.set(note.id, { ...note });
      return { ...note };
    },
  };

  return {
    local,
    remote,
    localNotes,
    remoteNotes,
    setFailWrites: (err: Error | undefined) => { failWrites = err; },
    getUpdates: () => updates,
  };
}

function baseNote(id: string): LocalNote {
  return {
    id,
    userId: OWNER.userId,
    gameId: OWNER.gameId,
    body: 'nota inicial',
    imageDataUrl: GIF_URL,
    createdAt: '2026-09-01T10:00:00.000Z',
    updatedAt: '2026-09-01T10:00:00.000Z',
  };
}

test('offline text edit against server-migrated image syncs and preserves imageKey without reintroducing base64', async () => {
  const initial = baseNote('edit-text');
  const stores = makeStores([initial]);
  await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });

  const edited: LocalNote = { ...initial, body: 'texto novo', updatedAt: '2026-09-02T10:00:00.000Z' };
  stores.setFailWrites(new Error('Failed to fetch'));
  assert.equal((await writeNote(OWNER, edited, initial, { local: stores.local, remote: stores.remote, now })).status, 'pending');
  stores.setFailWrites(undefined);
  stores.remoteNotes.set(initial.id, migrateNote(initial, GIF_KEY));

  const result = await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.summary.synced, 1);
  assert.equal(stores.getUpdates(), 1);
  assert.equal(stores.remoteNotes.get(initial.id)?.imageKey, GIF_KEY);
  assert.equal(stores.remoteNotes.get(initial.id)?.imageDataUrl, undefined);
  assert.equal(stores.localNotes.get(initial.id)?.imageKey, GIF_KEY);
  assert.equal(stores.localNotes.get(initial.id)?.imageDataUrl, undefined);
});

test('offline image removal and image replacement sync cleanly after server migrates the original image to imageKey', async () => {
  const removeCase = baseNote('remove-img');
  const removeStores = makeStores([removeCase]);
  await syncNotes(OWNER, { local: removeStores.local, remote: removeStores.remote, now });
  const withoutImage: LocalNote = { ...removeCase, updatedAt: '2026-09-02T10:00:00.000Z' };
  delete withoutImage.imageDataUrl;
  removeStores.setFailWrites(new Error('Failed to fetch'));
  assert.equal((await writeNote(OWNER, withoutImage, removeCase, { local: removeStores.local, remote: removeStores.remote, now })).status, 'pending');
  removeStores.setFailWrites(undefined);
  removeStores.remoteNotes.set(removeCase.id, migrateNote(removeCase, GIF_KEY));

  const removedResult = await syncNotes(OWNER, { local: removeStores.local, remote: removeStores.remote, now });
  assert.equal(removedResult.conflicts.length, 0);
  assert.equal(removedResult.summary.synced, 1);
  assert.equal(removeStores.getUpdates(), 1);
  assert.deepEqual(removeStores.remoteNotes.get(removeCase.id), withoutImage);

  const replaceCase = baseNote('replace-img');
  const replaceStores = makeStores([replaceCase]);
  await syncNotes(OWNER, { local: replaceStores.local, remote: replaceStores.remote, now });
  const withPng: LocalNote = { ...replaceCase, imageDataUrl: PNG_URL, updatedAt: '2026-09-02T10:00:00.000Z' };
  replaceStores.setFailWrites(new Error('Failed to fetch'));
  assert.equal((await writeNote(OWNER, withPng, replaceCase, { local: replaceStores.local, remote: replaceStores.remote, now })).status, 'pending');
  replaceStores.setFailWrites(undefined);
  replaceStores.remoteNotes.set(replaceCase.id, migrateNote(replaceCase, GIF_KEY));

  const replacedResult = await syncNotes(OWNER, { local: replaceStores.local, remote: replaceStores.remote, now });
  assert.equal(replacedResult.conflicts.length, 0);
  assert.equal(replacedResult.summary.synced, 1);
  assert.equal(replaceStores.getUpdates(), 1);
  assert.deepEqual(replaceStores.remoteNotes.get(replaceCase.id), withPng);
});

test('a genuine server image change to a different image still triggers both-changed conflict', async () => {
  const initial = baseNote('real-conflict');
  const stores = makeStores([initial]);
  await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });
  const edited: LocalNote = { ...initial, body: 'texto local', updatedAt: '2026-09-02T10:00:00.000Z' };
  stores.setFailWrites(new Error('Failed to fetch'));
  await writeNote(OWNER, edited, initial, { local: stores.local, remote: stores.remote, now });
  stores.setFailWrites(undefined);
  stores.remoteNotes.set(initial.id, migrateNote(initial, PNG_KEY));

  const result = await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].kind, 'both-changed');
  assert.equal(stores.getUpdates(), 0);
});

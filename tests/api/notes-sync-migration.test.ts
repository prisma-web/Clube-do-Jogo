import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { noteFingerprint, type LocalNote } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from '@clube-do-jogo/data';
import type { NoteSyncMetadata } from '../../apps/web/src/lib/local-notes';
import {
  createSupabaseNotesRemote,
  resolveNoteConflict,
  syncNotes,
  writeNote,
  type NotesLocalStore,
  type NotesRemoteStore,
  type NotesRemoteUpdateOptions,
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
    update: async (note, expectedUpdatedAt, options) => {
      if (failWrites) throw failWrites;
      updates += 1;
      const current = remoteNotes.get(note.id);
      if (!current || current.updatedAt !== expectedUpdatedAt) return null;
      const next: LocalNote = options?.preserveImage
        ? {
            ...note,
            imageDataUrl: current.imageDataUrl,
            ...(current.imageKey ? { imageKey: current.imageKey } : {}),
          }
        : { ...note };
      if (options?.preserveImage && !current.imageKey) delete next.imageKey;
      remoteNotes.set(note.id, next);
      return { ...next };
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

test('direct writeNote and use-local conflict resolution preserve remote imageKey instead of sending base64 back', async () => {
  const initial = baseNote('direct-write');
  const stores = makeStores([initial]);
  await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });
  stores.remoteNotes.set(initial.id, migrateNote(initial, GIF_KEY));

  const directEdit: LocalNote = { ...initial, body: 'editado direto', updatedAt: '2026-09-02T10:00:00.000Z' };
  const sentCalls: Array<{ note: LocalNote; options?: NotesRemoteUpdateOptions }> = [];
  const origUpdate = stores.remote.update;
  stores.remote.update = async (note, expected, options) => {
    sentCalls.push({ note: { ...note }, options });
    return origUpdate(note, expected, options);
  };
  assert.deepEqual(
    await writeNote(OWNER, directEdit, initial, { local: stores.local, remote: stores.remote, now }),
    { status: 'synced' },
  );
  assert.equal(sentCalls[0]?.options?.preserveImage, true);
  assert.equal(stores.remoteNotes.get(initial.id)?.imageKey, GIF_KEY);
  assert.equal(stores.remoteNotes.get(initial.id)?.imageDataUrl, undefined);
  assert.equal(stores.localNotes.get(initial.id)?.imageKey, GIF_KEY);
  assert.equal(stores.localNotes.get(initial.id)?.imageDataUrl, undefined);

  const conflictNote = baseNote('conflict-use-local');
  const conflictStores = makeStores([conflictNote]);
  await syncNotes(OWNER, { local: conflictStores.local, remote: conflictStores.remote, now });
  const localEdit: LocalNote = { ...conflictNote, body: 'texto local', updatedAt: '2026-09-02T10:00:00.000Z' };
  const remoteEdit: LocalNote = migrateNote(
    { ...conflictNote, body: 'texto remoto', updatedAt: '2026-09-03T10:00:00.000Z' },
    GIF_KEY,
  );
  await conflictStores.local.saveNote(localEdit);
  conflictStores.remoteNotes.set(conflictNote.id, remoteEdit);
  const synced = await syncNotes(OWNER, { local: conflictStores.local, remote: conflictStores.remote, now });
  assert.equal(synced.conflicts[0]?.kind, 'both-changed');

  const conflictCalls: Array<{ note: LocalNote; options?: NotesRemoteUpdateOptions }> = [];
  const origConflictUpdate = conflictStores.remote.update;
  conflictStores.remote.update = async (note, expected, options) => {
    conflictCalls.push({ note: { ...note }, options });
    return origConflictUpdate(note, expected, options);
  };
  const resolved = await resolveNoteConflict(
    OWNER,
    conflictNote.id,
    'use-local',
    { local: conflictStores.local, remote: conflictStores.remote, now },
  );
  assert.equal(conflictCalls[0]?.options?.preserveImage, true);
  assert.equal(conflictCalls[0]?.note.imageKey, GIF_KEY);
  assert.equal(conflictCalls[0]?.note.imageDataUrl, undefined);
  assert.equal(resolved?.imageKey, GIF_KEY);
  assert.equal(resolved?.imageDataUrl, undefined);
  assert.equal(conflictStores.remoteNotes.get(conflictNote.id)?.imageKey, GIF_KEY);
  assert.equal(conflictStores.remoteNotes.get(conflictNote.id)?.imageDataUrl, undefined);
});

test('pre-N0b metadata without baselineSemanticHash still syncs offline image removal and replacement cleanly', async () => {
  for (const mode of ['remove', 'replace'] as const) {
    const initial = baseNote(`legacy-meta-${mode}`);
    const stores = makeStores([initial]);
    await stores.local.saveMetadata({
      noteId: initial.id,
      userId: OWNER.userId,
      gameId: OWNER.gameId,
      state: 'synced',
      localHash: noteFingerprint(initial),
      baselineHash: noteFingerprint(initial),
      baselineUpdatedAt: initial.updatedAt,
      attemptedAt: now(),
      confirmedAt: now(),
    });
    const edited: LocalNote = mode === 'remove'
      ? { id: initial.id, userId: initial.userId, gameId: initial.gameId, body: initial.body, createdAt: initial.createdAt, updatedAt: '2026-09-02T10:00:00.000Z' }
      : { ...initial, imageDataUrl: PNG_URL, updatedAt: '2026-09-02T10:00:00.000Z' };

    stores.setFailWrites(new Error('Failed to fetch'));
    assert.equal(
      (await writeNote(OWNER, edited, initial, { local: stores.local, remote: stores.remote, now })).status,
      'pending',
    );
    stores.setFailWrites(undefined);
    stores.remoteNotes.set(initial.id, migrateNote(initial, GIF_KEY));

    const result = await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });
    assert.equal(result.conflicts.length, 0, mode);
    assert.equal(result.summary.synced, 1, mode);
    assert.equal(stores.getUpdates(), 1, mode);
    assert.deepEqual(stores.remoteNotes.get(initial.id), edited);
  }
});

test('createSupabaseNotesRemote.list returns migrated imageKey instead of stale cached base64', async () => {
  const initial = baseNote('list-migrated');
  const stores = makeStores([initial]);
  await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });
  const selects: string[] = [];
  const supabase = {
    from: () => ({
      select: (cols: string) => {
        selects.push(cols);
        const query = {
          eq: () => query,
          order: () => query,
          range: async () => ({
            data: [{
              id: initial.id,
              user_id: initial.userId,
              game_id: initial.gameId,
              body: initial.body,
              image_key: GIF_KEY,
              created_at: initial.createdAt,
              updated_at: initial.updatedAt,
            }],
            error: null,
          }),
        };
        return query;
      },
    }),
  } as unknown as DataSupabaseClient;

  const remote = createSupabaseNotesRemote(supabase, stores.local);
  const listed = await remote.list(OWNER);
  assert.equal(selects.length, 1);
  assert.ok(selects[0].includes('image_key'));
  assert.equal(listed[0]?.imageKey, GIF_KEY);
  assert.equal(listed[0]?.imageDataUrl, undefined);
});

type StoredNoteRow = {
  id: string;
  user_id: string;
  game_id: string;
  body: string;
  image_data_url: string | null;
  image_key: string | null;
  created_at: string;
  updated_at: string;
};

function makeTriggeredSupabase(initial: LocalNote[], hooks?: {
  onSelect?: () => void;
  failSingleSelect?: Error;
}) {
  const rows = new Map<string, StoredNoteRow>(
    initial.map((note) => [
      note.id,
      {
        id: note.id,
        user_id: note.userId,
        game_id: note.gameId,
        body: note.body,
        image_data_url: note.imageDataUrl ?? null,
        image_key: note.imageKey ?? null,
        created_at: note.createdAt,
        updated_at: note.updatedAt,
      },
    ]),
  );
  const updatePayloads: Array<Record<string, unknown>> = [];

  const supabase = {
    from: () => ({
      select: (cols: string) => {
        const filters = new Map<string, string>();
        let inIds: string[] | undefined;
        const filterRows = () =>
          [...rows.values()].filter((row) => {
            for (const [k, v] of filters.entries()) {
              if ((row as Record<string, unknown>)[k] !== v) return false;
            }
            if (inIds && !inIds.includes(row.id)) return false;
            return true;
          });
        const project = (row: StoredNoteRow) => {
          if (cols === '*') return { ...row };
          const picked: Record<string, unknown> = {};
          for (const col of cols.split(',')) picked[col] = (row as Record<string, unknown>)[col];
          return picked;
        };
        const query = {
          eq: (col: string, val: string) => { filters.set(col, val); return query; },
          order: () => query,
          in: (_col: string, vals: string[]) => { inIds = vals; return Promise.resolve({ data: filterRows().map(project), error: null }); },
          range: async () => {
            const result = filterRows().map(project);
            hooks?.onSelect?.();
            return { data: result, error: null };
          },
          maybeSingle: async () => {
            if (hooks?.failSingleSelect) return { data: null, error: { message: hooks.failSingleSelect.message } };
            const found = filterRows()[0];
            hooks?.onSelect?.();
            return { data: found ? project(found) : null, error: null };
          },
        };
        return query;
      },
      update: (payload: Record<string, unknown>) => {
        const filters = new Map<string, string>();
        const query = {
          eq: (col: string, val: string) => { filters.set(col, val); return query; },
          select: async () => {
            updatePayloads.push({ ...payload });
            const matched = [...rows.values()].filter((row) => {
              for (const [k, v] of filters.entries()) {
                if ((row as Record<string, unknown>)[k] !== v) return false;
              }
              return true;
            });
            const updated: StoredNoteRow[] = [];
            for (const oldRow of matched) {
              const next: StoredNoteRow = { ...oldRow, ...payload } as StoredNoteRow;
              if (
                next.image_data_url !== null &&
                next.image_data_url !== oldRow.image_data_url &&
                next.image_key === oldRow.image_key
              ) {
                next.image_key = null;
              }
              rows.set(oldRow.id, next);
              updated.push({ ...next });
            }
            return { data: updated, error: null };
          },
        };
        return query;
      },
    }),
  } as unknown as DataSupabaseClient;

  return {
    supabase,
    rows,
    updatePayloads,
    migrateInPlace: (id: string, key: string) => {
      const row = rows.get(id);
      if (row) rows.set(id, { ...row, image_data_url: null, image_key: key });
    },
  };
}

test('createSupabaseNotesRemote omits image columns during concurrent migration on writeNote, syncNotes, and use-local', async () => {
  const initialDirect = baseNote('race-direct');
  const directStores = makeStores([initialDirect]);
  await syncNotes(OWNER, { local: directStores.local, remote: directStores.remote, now });
  const directDb = makeTriggeredSupabase([initialDirect]);
  const directRemote = createSupabaseNotesRemote(directDb.supabase, directStores.local);
  directDb.migrateInPlace(initialDirect.id, GIF_KEY);

  const directEdit: LocalNote = { ...initialDirect, body: 'texto direto', updatedAt: '2026-09-02T10:00:00.000Z' };
  assert.deepEqual(
    await writeNote(OWNER, directEdit, initialDirect, { local: directStores.local, remote: directRemote, now }),
    { status: 'synced' },
  );
  assert.equal(directDb.updatePayloads.length, 1);
  assert.equal('image_data_url' in directDb.updatePayloads[0], false);
  assert.equal('image_key' in directDb.updatePayloads[0], false);
  assert.equal(directDb.rows.get(initialDirect.id)?.image_key, GIF_KEY);
  assert.equal(directDb.rows.get(initialDirect.id)?.image_data_url, null);
  assert.equal(directStores.localNotes.get(initialDirect.id)?.imageKey, GIF_KEY);
  assert.equal(directStores.localNotes.get(initialDirect.id)?.imageDataUrl, undefined);

  const initialSync = baseNote('race-sync');
  const syncStores = makeStores([initialSync]);
  await syncNotes(OWNER, { local: syncStores.local, remote: syncStores.remote, now });
  const offlineEdit: LocalNote = { ...initialSync, body: 'texto offline', updatedAt: '2026-09-02T10:00:00.000Z' };
  syncStores.setFailWrites(new Error('Failed to fetch'));
  assert.equal(
    (await writeNote(OWNER, offlineEdit, initialSync, { local: syncStores.local, remote: syncStores.remote, now })).status,
    'pending',
  );
  let migratedBetweenListAndUpdate = false;
  const syncDb = makeTriggeredSupabase([initialSync], {
    onSelect: () => {
      if (!migratedBetweenListAndUpdate) {
        migratedBetweenListAndUpdate = true;
        syncDb.migrateInPlace(initialSync.id, GIF_KEY);
      }
    },
  });
  const syncRemote = createSupabaseNotesRemote(syncDb.supabase, syncStores.local);
  const syncResult = await syncNotes(OWNER, { local: syncStores.local, remote: syncRemote, now });
  assert.equal(syncResult.conflicts.length, 0);
  assert.equal(syncResult.summary.synced, 1);
  assert.equal(syncDb.updatePayloads.length, 1);
  assert.equal('image_data_url' in syncDb.updatePayloads[0], false);
  assert.equal('image_key' in syncDb.updatePayloads[0], false);
  assert.equal(syncDb.rows.get(initialSync.id)?.image_key, GIF_KEY);
  assert.equal(syncDb.rows.get(initialSync.id)?.image_data_url, null);
  assert.equal(syncStores.localNotes.get(initialSync.id)?.imageKey, GIF_KEY);
  assert.equal(syncStores.localNotes.get(initialSync.id)?.imageDataUrl, undefined);

  const initialConflict = baseNote('race-conflict');
  const conflictStores = makeStores([initialConflict]);
  await syncNotes(OWNER, { local: conflictStores.local, remote: conflictStores.remote, now });
  const localVersion: LocalNote = { ...initialConflict, body: 'local ganha', updatedAt: '2026-09-02T10:00:00.000Z' };
  const remoteVersion: LocalNote = { ...initialConflict, body: 'remoto antigo', updatedAt: '2026-09-03T10:00:00.000Z' };
  await conflictStores.local.saveNote(localVersion);
  conflictStores.remoteNotes.set(initialConflict.id, remoteVersion);
  assert.equal(
    (await syncNotes(OWNER, { local: conflictStores.local, remote: conflictStores.remote, now })).conflicts[0]?.kind,
    'both-changed',
  );
  let migratedBetweenGetAndUpdate = false;
  const conflictDb = makeTriggeredSupabase([remoteVersion], {
    onSelect: () => {
      if (!migratedBetweenGetAndUpdate) {
        migratedBetweenGetAndUpdate = true;
        conflictDb.migrateInPlace(initialConflict.id, GIF_KEY);
      }
    },
  });
  const conflictRemote = createSupabaseNotesRemote(conflictDb.supabase, conflictStores.local);
  const resolved = await resolveNoteConflict(
    OWNER,
    initialConflict.id,
    'use-local',
    { local: conflictStores.local, remote: conflictRemote, now },
  );
  assert.equal(conflictDb.updatePayloads.length, 1);
  assert.equal('image_data_url' in conflictDb.updatePayloads[0], false);
  assert.equal('image_key' in conflictDb.updatePayloads[0], false);
  assert.equal(conflictDb.rows.get(initialConflict.id)?.image_key, GIF_KEY);
  assert.equal(conflictDb.rows.get(initialConflict.id)?.image_data_url, null);
  assert.equal(resolved?.imageKey, GIF_KEY);
  assert.equal(resolved?.imageDataUrl, undefined);
  assert.equal(conflictStores.localNotes.get(initialConflict.id)?.imageKey, GIF_KEY);
  assert.equal(conflictStores.localNotes.get(initialConflict.id)?.imageDataUrl, undefined);
});

test('writeNote keeps edit pending when remote lookup fails on non-baseline edit, and still upgrades offloaded imageKey', async () => {
  const initial = baseNote('read-503');
  const stores = makeStores([initial]);
  await syncNotes(OWNER, { local: stores.local, remote: stores.remote, now });

  const firstOfflineEdit: LocalNote = { ...initial, body: 'edit 1 offline', updatedAt: '2026-09-02T10:00:00.000Z' };
  stores.setFailWrites(new Error('Failed to fetch'));
  assert.equal(
    (await writeNote(OWNER, firstOfflineEdit, initial, { local: stores.local, remote: stores.remote, now })).status,
    'pending',
  );

  const failingDb = makeTriggeredSupabase([migrateNote(initial, GIF_KEY)], {
    failSingleSelect: new Error('503 Service Unavailable'),
  });
  const failingRemote = createSupabaseNotesRemote(failingDb.supabase, stores.local);
  const secondEdit: LocalNote = { ...firstOfflineEdit, body: 'edit 2 online', updatedAt: '2026-09-03T10:00:00.000Z' };
  const pendingResult = await writeNote(
    OWNER,
    secondEdit,
    firstOfflineEdit,
    { local: stores.local, remote: failingRemote, now },
  );
  assert.equal(pendingResult.status, 'pending');
  assert.equal(failingDb.updatePayloads.length, 0);
  assert.equal(failingDb.rows.get(initial.id)?.image_key, GIF_KEY);
  assert.equal(failingDb.rows.get(initial.id)?.image_data_url, null);

  let migratedAfterGet = false;
  const racingDb = makeTriggeredSupabase([initial], {
    onSelect: () => {
      if (!migratedAfterGet) {
        migratedAfterGet = true;
        racingDb.migrateInPlace(initial.id, GIF_KEY);
      }
    },
  });
  const racingRemote = createSupabaseNotesRemote(racingDb.supabase, stores.local);
  assert.deepEqual(
    await writeNote(OWNER, secondEdit, firstOfflineEdit, { local: stores.local, remote: racingRemote, now }),
    { status: 'synced' },
  );
  assert.equal(racingDb.updatePayloads.length, 1);
  assert.equal('image_data_url' in racingDb.updatePayloads[0], false);
  assert.equal('image_key' in racingDb.updatePayloads[0], false);
  assert.equal(racingDb.rows.get(initial.id)?.image_key, GIF_KEY);
  assert.equal(stores.localNotes.get(initial.id)?.imageKey, GIF_KEY);
  assert.equal(stores.localNotes.get(initial.id)?.imageDataUrl, undefined);

  const offloadBase = baseNote('offload-upgrade');
  const offloadStores = makeStores([offloadBase]);
  await syncNotes(OWNER, { local: offloadStores.local, remote: offloadStores.remote, now });
  const offloadDb = makeTriggeredSupabase([offloadBase]);
  const offloadRemote = createSupabaseNotesRemote(offloadDb.supabase, offloadStores.local);
  const offloaded: LocalNote = migrateNote(
    { ...offloadBase, body: 'offloaded', updatedAt: '2026-09-02T10:00:00.000Z' },
    GIF_KEY,
  );
  assert.deepEqual(
    await writeNote(OWNER, offloaded, offloadBase, { local: offloadStores.local, remote: offloadRemote, now }),
    { status: 'synced' },
  );
  assert.equal(offloadDb.updatePayloads[0]?.image_key, GIF_KEY);
  assert.equal(offloadDb.updatePayloads[0]?.image_data_url, null);
  assert.equal(offloadDb.rows.get(offloadBase.id)?.image_key, GIF_KEY);
  assert.equal(offloadDb.rows.get(offloadBase.id)?.image_data_url, null);
});

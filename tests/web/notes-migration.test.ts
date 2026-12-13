import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { LocalNote } from '../../apps/web/src/lib/types';
import type { NoteSyncMetadata } from '../../apps/web/src/lib/local-notes';
import {
  NotesWriteError,
  classifyNotesWriteError,
  forgetDeletedNote,
  noteFingerprint,
  resolveNoteConflict,
  syncNotes,
  writeNote,
  type NotesLocalStore,
  type NotesRemoteStore,
  type NotesRemoteUpdateOptions,
  type NotesSyncContext,
} from '../../apps/web/src/lib/notes-sync';

const context = { userId: 'user-a', gameId: 'game-a' } satisfies NotesSyncContext;
const fixedNow = () => '2026-09-10T12:00:00.000Z';

function makeNote(id: string, patch: Partial<LocalNote> = {}): LocalNote {
  return {
    id,
    userId: context.userId,
    gameId: context.gameId,
    body: `nota ${id}`,
    createdAt: '2026-09-01T10:00:00.000Z',
    updatedAt: '2026-09-01T10:00:00.000Z',
    ...patch,
  };
}

function copy<T>(value: T): T {
  return structuredClone(value);
}

class MemoryLocalStore implements NotesLocalStore {
  notes = new Map<string, LocalNote>();
  metadata = new Map<string, NoteSyncMetadata>();

  constructor(notes: LocalNote[] = []) {
    for (const note of notes) this.notes.set(`${note.userId}:${note.id}`, copy(note));
  }

  async listNotes(target: NotesSyncContext) {
    return [...this.notes.values()].filter(note => note.userId === target.userId && note.gameId === target.gameId).map(copy);
  }

  async saveNote(note: LocalNote) {
    this.notes.set(`${note.userId}:${note.id}`, copy(note));
  }

  async listMetadata(target: NotesSyncContext) {
    return [...this.metadata.values()].filter(record => record.userId === target.userId && record.gameId === target.gameId).map(copy);
  }

  async getMetadata(userId: string, noteId: string) {
    const record = this.metadata.get(`${userId}:${noteId}`);
    return record ? copy(record) : undefined;
  }

  async saveMetadata(metadata: NoteSyncMetadata) {
    this.metadata.set(`${metadata.userId}:${metadata.noteId}`, copy(metadata));
  }

  async forget(userId: string, noteId: string) {
    this.notes.delete(`${userId}:${noteId}`);
    this.metadata.delete(`${userId}:${noteId}`);
  }
}

class MemoryRemoteStore implements NotesRemoteStore {
  notes = new Map<string, LocalNote>();
  insertCalls = new Map<string, number>();
  updateCalls = new Map<string, number>();
  failInsertBeforeCommit = new Set<string>();
  failInsertAfterCommit = new Set<string>();
  writeError?: NotesWriteError;
  writesBeforeError = Infinity;
  failList = false;
  failWrites?: Error;

  constructor(notes: LocalNote[] = []) {
    for (const note of notes) this.notes.set(note.id, copy(note));
  }

  async list(target: NotesSyncContext) {
    if (this.failList) throw new Error('offline');
    return [...this.notes.values()].filter(note => note.userId === target.userId && note.gameId === target.gameId).map(copy);
  }

  async get(target: NotesSyncContext, noteId: string) {
    const note = this.notes.get(noteId);
    return note?.userId === target.userId && note.gameId === target.gameId ? copy(note) : null;
  }

  async insert(note: LocalNote) {
    this.insertCalls.set(note.id, (this.insertCalls.get(note.id) || 0) + 1);
    this.guardWrite();
    if (this.failInsertBeforeCommit.delete(note.id)) throw new Error('network-before-commit');
    if (this.notes.has(note.id)) throw new Error('duplicate-id');
    this.notes.set(note.id, copy(note));
    if (this.failInsertAfterCommit.delete(note.id)) throw new Error('network-after-commit');
    return copy(note);
  }

  private guardWrite() {
    if (this.failWrites) throw this.failWrites;
    if (!this.writeError) return;
    if (this.writesBeforeError > 0) {
      this.writesBeforeError -= 1;
      return;
    }
    throw this.writeError;
  }

  async update(note: LocalNote, expectedRemoteUpdatedAt: string, options?: NotesRemoteUpdateOptions) {
    this.updateCalls.set(note.id, (this.updateCalls.get(note.id) || 0) + 1);
    this.guardWrite();
    const current = this.notes.get(note.id);
    if (!current || current.updatedAt !== expectedRemoteUpdatedAt) return null;
    const saved = options?.preserveImage
      ? {
          ...copy(note),
          imageDataUrl: current.imageDataUrl,
          ...(current.imageKey ? { imageKey: current.imageKey } : {}),
        }
      : copy(note);
    if (options?.preserveImage && !current.imageKey) delete saved.imageKey;
    this.notes.set(note.id, saved);
    return copy(saved);
  }
}

test('evolui o IndexedDB v2 sem alterar a nota legada e persiste metadados separados', async ({ page }) => {
  await page.route('http://notes.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>notes</title>' }));
  await page.goto('http://notes.test/');
  const legacy = makeNote('legacy-idb', {
    body: 'legado intacto',
    imageDataUrl: 'data:image/png;base64,aW50YWN0',
    createdAt: '2024-01-02T03:04:05.000Z',
    updatedAt: '2024-06-07T08:09:10.000Z',
  });

  await page.evaluate(async note => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('clube-do-jogo-local');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('clube-do-jogo-local', 2);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('notes', { keyPath: 'id' });
        store.createIndex('game', ['userId', 'gameId']);
        store.put(note);
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }, legacy);

  const bundle = await build({
    entryPoints: [path.resolve(process.cwd(), 'apps/web/src/lib/local-notes.ts')],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'LocalNotesTest',
    write: false,
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  const persisted = await page.evaluate(async ({ target, expected }) => {
    const api = (globalThis as unknown as {
      LocalNotesTest: {
        loadNotes(userId: string, gameId: string): Promise<LocalNote[]>;
        saveNoteSyncMetadata(metadata: NoteSyncMetadata): Promise<void>;
        loadNoteSyncMetadata(userId: string, gameId: string): Promise<NoteSyncMetadata[]>;
      };
    }).LocalNotesTest;
    await api.saveNoteSyncMetadata({
      noteId: expected.id,
      userId: expected.userId,
      gameId: expected.gameId,
      state: 'pending',
      localHash: 'hash-separado',
    });
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('clube-do-jogo-local');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const storeNames = [...database.objectStoreNames];
    database.close();
    return {
      notes: await api.loadNotes(target.userId, target.gameId),
      metadata: await api.loadNoteSyncMetadata(target.userId, target.gameId),
      storeNames,
    };
  }, { target: context, expected: legacy });

  expect(persisted.notes).toEqual([legacy]);
  expect(persisted.metadata).toEqual([expect.objectContaining({ noteId: legacy.id, state: 'pending', localHash: 'hash-separado' })]);
  expect(persisted.storeNames.sort()).toEqual(['note-sync', 'notes']);
});

test('confirma por registro, mantém a falha parcial e faz retry idempotente', async () => {
  const first = makeNote('first');
  const second = makeNote('second', { imageDataUrl: 'data:image/png;base64,AAECAw==' });
  const local = new MemoryLocalStore([first, second]);
  const remote = new MemoryRemoteStore();
  remote.failInsertBeforeCommit.add(second.id);

  const partial = await syncNotes(context, { local, remote, now: fixedNow });

  expect(partial.summary).toEqual({ total: 2, pending: 0, synced: 1, conflicts: 0, errors: 1 });
  expect((await local.getMetadata(context.userId, first.id))?.state).toBe('synced');
  expect((await local.getMetadata(context.userId, second.id))?.state).toBe('error');
  expect(await local.listNotes(context)).toEqual([first, second]);

  const retried = await syncNotes(context, { local, remote, now: fixedNow });

  expect(retried.summary.errors).toBe(0);
  expect(retried.summary.synced).toBe(2);
  expect(remote.notes.size).toBe(2);
  expect(remote.notes.get(second.id)).toEqual(second);
  expect(remote.insertCalls.get(first.id)).toBe(1);
  expect(remote.insertCalls.get(second.id)).toBe(2);
});

test('reconcilia resposta perdida sem duplicar nem remover texto, imagem ou timestamps', async () => {
  const image = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  const note = makeNote('lost-response', {
    body: 'texto original\nsegunda linha',
    imageDataUrl: image,
    createdAt: '2025-03-02T03:04:05.678Z',
    updatedAt: '2025-04-03T02:01:00.123Z',
  });
  const local = new MemoryLocalStore([note]);
  const remote = new MemoryRemoteStore();
  remote.failInsertAfterCommit.add(note.id);

  const result = await syncNotes(context, { local, remote, now: fixedNow });

  expect(result.summary.synced).toBe(1);
  expect(remote.insertCalls.get(note.id)).toBe(1);
  expect(remote.notes.get(note.id)).toEqual(note);
  const metadata = await local.getMetadata(context.userId, note.id);
  expect(metadata?.state).toBe('synced');
  expect(metadata?.baselineHash).toBe(noteFingerprint(note));

  await syncNotes(context, { local, remote, now: fixedNow });
  expect(remote.insertCalls.get(note.id)).toBe(1);
});

test('preserva as duas versões sem baseline e só escreve após resolução explícita', async () => {
  const localVersion = makeNote('conflict', { body: 'versão do navegador', imageDataUrl: 'data:image/png;base64,bG9jYWw=' });
  const remoteVersion = makeNote('conflict', {
    body: 'versão do celular',
    imageDataUrl: 'data:image/png;base64,cmVtb3Rl',
    updatedAt: '2026-09-02T10:00:00.000Z',
  });
  const local = new MemoryLocalStore([localVersion]);
  const remote = new MemoryRemoteStore([remoteVersion]);

  const result = await syncNotes(context, { local, remote, now: fixedNow });

  expect(result.summary.conflicts).toBe(1);
  expect(result.conflicts[0]).toMatchObject({
    kind: 'different-without-baseline',
    local: localVersion,
    remote: remoteVersion,
    resolutions: ['use-local', 'use-remote'],
  });
  expect(remote.notes.get(localVersion.id)).toEqual(remoteVersion);
  expect((await local.listNotes(context))[0]).toEqual(localVersion);
  expect(remote.updateCalls.get(localVersion.id)).toBeUndefined();

  const resolved = await resolveNoteConflict(context, localVersion.id, 'use-local', { local, remote, now: fixedNow });

  expect(resolved).toEqual(localVersion);
  expect(remote.notes.get(localVersion.id)).toEqual(localVersion);
  expect((await local.getMetadata(context.userId, localVersion.id))?.state).toBe('synced');
});

test('adota mudança remota unilateral e mantém conflito quando ambos mudaram', async () => {
  const baseline = makeNote('existing');
  const local = new MemoryLocalStore([baseline]);
  const remote = new MemoryRemoteStore([baseline]);
  await syncNotes(context, { local, remote, now: fixedNow });

  const remoteEdit = makeNote('existing', { body: 'edição remota', updatedAt: '2026-09-03T10:00:00.000Z' });
  remote.notes.set(baseline.id, remoteEdit);
  const remoteWon = await syncNotes(context, { local, remote, now: fixedNow });
  expect(remoteWon.notes).toEqual([remoteEdit]);
  expect((await local.listNotes(context))[0]).toEqual(remoteEdit);

  const localEdit = { ...remoteEdit, body: 'edição local', updatedAt: '2026-09-04T10:00:00.000Z' };
  await local.saveNote(localEdit);
  const secondRemoteEdit = { ...remoteEdit, body: 'outra edição remota', updatedAt: '2026-09-05T10:00:00.000Z' };
  remote.notes.set(baseline.id, secondRemoteEdit);

  const bothChanged = await syncNotes(context, { local, remote, now: fixedNow });
  expect(bothChanged.conflicts[0]).toMatchObject({ kind: 'both-changed', local: localEdit, remote: secondRemoteEdit });
  expect(remote.notes.get(baseline.id)).toEqual(secondRemoteEdit);
  expect((await local.listNotes(context))[0]).toEqual(localEdit);
});

test('edição local pendente sobre nota migrada para a chave dos mesmos bytes é enviada sem conflito', async () => {
  const owner = { userId: '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f', gameId: context.gameId } satisfies NotesSyncContext;
  const gif = 'R0lGODlhAgACAIAAAExpccgKHiH5BAUAAAAALAAAAAACAAIAAAICjFMAOw==';
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWM4wSV3gkuOAUIBABz2A8H7mMe9AAAAAElFTkSuQmCC';
  const keyOf = (base64: string, extension: string) =>
    `notes/${owner.userId}/${createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex')}.${extension}`;
  const moveTo = (note: LocalNote, imageKey: string): LocalNote => {
    const moved: LocalNote = { ...note, imageKey };
    delete moved.imageDataUrl;
    return moved;
  };

  for (const [movedKey, expected] of [[keyOf(gif, 'gif'), 'synced'], [keyOf(png, 'png'), 'both-changed']] as const) {
    const legacy = makeNote(`moved-${expected}`, { userId: owner.userId, imageDataUrl: `data:image/gif;base64,${gif}` });
    const local = new MemoryLocalStore([legacy]);
    const remote = new MemoryRemoteStore([legacy]);
    await syncNotes(owner, { local, remote, now: fixedNow });

    remote.notes.set(legacy.id, moveTo(legacy, movedKey));
    const localEdit = { ...legacy, body: 'escrita offline', updatedAt: '2026-09-04T10:00:00.000Z' };
    await local.saveNote(localEdit);
    const result = await syncNotes(owner, { local, remote, now: fixedNow });

    if (expected === 'synced') {
      expect(result.conflicts).toEqual([]);
      expect(result.summary.synced).toBe(1);
      expect(remote.notes.get(legacy.id)).toEqual(moveTo(localEdit, movedKey));
      expect((await local.listNotes(owner))[0]).toEqual(moveTo(localEdit, movedKey));
      expect((await local.getMetadata(owner.userId, legacy.id))?.state).toBe('synced');
    } else {
      expect(result.conflicts[0]).toMatchObject({ kind: 'both-changed', local: localEdit });
      expect(remote.notes.get(legacy.id)?.imageKey).toBe(movedKey);
    }
  }

  for (const [label, editOf] of [
    ['remove', (base: LocalNote) => {
      const next: LocalNote = { ...base, updatedAt: '2026-09-05T10:00:00.000Z' };
      delete next.imageDataUrl;
      return next;
    }],
    ['replace', (base: LocalNote) => ({ ...base, imageDataUrl: `data:image/png;base64,${png}`, updatedAt: '2026-09-05T10:00:00.000Z' })],
  ] as const) {
    const legacy = makeNote(`moved-${label}`, { userId: owner.userId, imageDataUrl: `data:image/gif;base64,${gif}` });
    const local = new MemoryLocalStore([legacy]);
    const remote = new MemoryRemoteStore([legacy]);
    await syncNotes(owner, { local, remote, now: fixedNow });

    const edited = editOf(legacy);
    remote.failWrites = new Error('Failed to fetch');
    expect(await writeNote(owner, edited, legacy, { local, remote, now: fixedNow })).toEqual({ status: 'pending', error: 'Failed to fetch' });
    remote.failWrites = undefined;
    remote.notes.set(legacy.id, moveTo(legacy, keyOf(gif, 'gif')));

    const result = await syncNotes(owner, { local, remote, now: fixedNow });
    expect(result.conflicts).toEqual([]);
    expect(result.summary.synced).toBe(1);
    expect(remote.notes.get(legacy.id)).toEqual(edited);
  }
});

test('envia edição local com compare-and-set e rejeita resolução de conflito obsoleta', async () => {
  const baseline = makeNote('guarded-update', { imageDataUrl: 'data:image/png;base64,b3JpZ2luYWw=' });
  const local = new MemoryLocalStore([baseline]);
  const remote = new MemoryRemoteStore([baseline]);
  await syncNotes(context, { local, remote, now: fixedNow });

  const localEdit = {
    ...baseline,
    body: 'edição local preservada',
    imageDataUrl: 'data:image/png;base64,ZWRpdGFkYQ==',
    updatedAt: '2026-09-06T10:00:00.000Z',
  };
  await local.saveNote(localEdit);
  const sent = await syncNotes(context, { local, remote, now: fixedNow });
  expect(sent.summary.synced).toBe(1);
  expect(remote.notes.get(baseline.id)).toEqual(localEdit);
  expect(remote.updateCalls.get(baseline.id)).toBe(1);

  const localAgain = { ...localEdit, body: 'local de novo', updatedAt: '2026-09-07T10:00:00.000Z' };
  const remoteAgain = { ...localEdit, body: 'remoto de novo', updatedAt: '2026-09-08T10:00:00.000Z' };
  await local.saveNote(localAgain);
  remote.notes.set(baseline.id, remoteAgain);
  await syncNotes(context, { local, remote, now: fixedNow });

  remote.notes.set(baseline.id, { ...remoteAgain, body: 'mudou após abrir conflito', updatedAt: '2026-09-09T10:00:00.000Z' });
  await expect(resolveNoteConflict(context, baseline.id, 'use-local', { local, remote, now: fixedNow })).rejects.toThrow(/mudou depois/);
  expect((await local.getMetadata(context.userId, baseline.id))?.state).toBe('conflict');
  expect(remote.notes.get(baseline.id)?.body).toBe('mudou após abrir conflito');
});

test('não ressuscita exclusão remota e guarda a cópia local após aceitá-la', async () => {
  const note = makeNote('deleted-remotely');
  const local = new MemoryLocalStore([note]);
  const remote = new MemoryRemoteStore([note]);
  await syncNotes(context, { local, remote, now: fixedNow });
  remote.notes.delete(note.id);

  const deleted = await syncNotes(context, { local, remote, now: fixedNow });

  expect(deleted.conflicts[0]).toMatchObject({
    kind: 'remote-deleted',
    local: note,
    resolutions: ['restore-local', 'accept-remote-deletion'],
  });
  expect(remote.insertCalls.get(note.id)).toBeUndefined();

  await resolveNoteConflict(context, note.id, 'accept-remote-deletion', { local, remote, now: fixedNow });
  expect(await local.listNotes(context)).toEqual([note]);

  const nextSession = await syncNotes(context, { local, remote, now: fixedNow });
  expect(nextSession.notes).toEqual([]);
  expect(nextSession.summary.conflicts).toBe(0);
  expect(remote.insertCalls.get(note.id)).toBeUndefined();
});

test('baixa notas em sessão nova, isola contas e preserva local durante falha de leitura', async () => {
  const remoteNote = makeNote('remote-only');
  const otherNote = makeNote('other-user', { userId: 'user-b' });
  const localOnly = makeNote('offline-local');
  const local = new MemoryLocalStore([localOnly]);
  const remote = new MemoryRemoteStore([remoteNote, otherNote]);

  const firstSession = await syncNotes(context, { local, remote, now: fixedNow });
  expect(firstSession.notes.map(note => note.id).sort()).toEqual(['offline-local', 'remote-only']);
  expect((await local.listNotes(context)).map(note => note.id).sort()).toEqual(['offline-local', 'remote-only']);
  expect(firstSession.notes).not.toContainEqual(otherNote);

  remote.failList = true;
  const offline = await syncNotes(context, { local, remote, now: fixedNow });
  expect(offline.remoteReadError).toBe('offline');
  expect(offline.notes.map(note => note.id).sort()).toEqual(['offline-local', 'remote-only']);
  expect(await local.listNotes(context)).toHaveLength(2);
});

test('classifica recusas do guard_personal_payload', () => {
  const limited = classifyNotesWriteError({ code: 'P0001', message: 'Too many changes; try again later' });
  expect(limited).toBeInstanceOf(NotesWriteError);
  expect((limited as NotesWriteError).kind).toBe('rate-limited');
  const image = classifyNotesWriteError({ code: 'P0001', message: 'Use an image of up to 4 MB in PNG, JPEG, WebP or GIF format' });
  expect((image as NotesWriteError).kind).toBe('rejected');
  expect(classifyNotesWriteError({ code: '23505', message: 'duplicate key' })).not.toBeInstanceOf(NotesWriteError);
  expect(classifyNotesWriteError({ code: '42501', message: 'row-level security' })).not.toBeInstanceOf(NotesWriteError);
  const tooLong = classifyNotesWriteError({
    code: '23514',
    message: 'new row for relation "game_notes" violates check constraint "game_notes_body_check"',
  });
  expect(tooLong).toBeInstanceOf(NotesWriteError);
  expect(tooLong.message).toBe('A anotação pode ter até 10.000 caracteres.');
  expect(classifyNotesWriteError({ code: '22001', message: 'value too long for type' }).message).not.toMatch(/value too long/);
});

test('para de escrever após o limite de taxa e deixa o restante pendente', async () => {
  const notes = ['a', 'b', 'c', 'd'].map(id => makeNote(id));
  const local = new MemoryLocalStore(notes);
  const remote = new MemoryRemoteStore();
  remote.writeError = new NotesWriteError('rate-limited', 'limite');
  remote.writesBeforeError = 1;

  const limited = await syncNotes(context, { local, remote, now: fixedNow });

  expect(limited.summary).toEqual({ total: 4, pending: 3, synced: 1, conflicts: 0, errors: 0 });
  const attempts = [...remote.insertCalls.values()].reduce((sum, count) => sum + count, 0);
  expect(attempts).toBe(2);
  expect(limited.notes).toHaveLength(4);
  expect(await local.listNotes(context)).toHaveLength(4);

  remote.writeError = undefined;
  const drained = await syncNotes(context, { local, remote, now: fixedNow });
  expect(drained.summary.synced).toBe(4);
  expect(remote.notes.size).toBe(4);
});

test('não reenvia uma versão recusada até a nota mudar ou o usuário pedir', async () => {
  const note = makeNote('rejected', { imageDataUrl: 'data:image/heic;base64,AAAA' });
  const local = new MemoryLocalStore([note]);
  const remote = new MemoryRemoteStore();
  remote.writeError = new NotesWriteError('rejected', 'imagem recusada');
  remote.writesBeforeError = 0;

  const first = await syncNotes(context, { local, remote, now: fixedNow });
  expect(first.summary.errors).toBe(1);
  expect(first.items[0].error).toBe('imagem recusada');
  expect(await local.listNotes(context)).toEqual([note]);

  const automatic = await syncNotes(context, { local, remote, now: fixedNow });
  expect(automatic.summary.errors).toBe(1);
  expect(remote.insertCalls.get(note.id)).toBe(1);

  remote.writeError = undefined;
  const manual = await syncNotes(context, { local, remote, now: fixedNow }, { retryRejected: true });
  expect(manual.summary.synced).toBe(1);
  expect(remote.insertCalls.get(note.id)).toBe(2);
});

test('grava nota nova localmente antes do servidor e a mantém pendente quando a rede falha', async () => {
  const local = new MemoryLocalStore();
  const remote = new MemoryRemoteStore();
  const note = makeNote('offline-write', { imageDataUrl: 'data:image/png;base64,b2ZmbGluZQ==' });
  remote.failWrites = new Error('Failed to fetch');

  const offline = await writeNote(context, note, undefined, { local, remote, now: fixedNow });

  expect(offline).toEqual({ status: 'pending', error: 'Failed to fetch' });
  expect(await local.listNotes(context)).toEqual([note]);
  expect((await local.getMetadata(context.userId, note.id))?.state).toBe('pending');
  expect(remote.notes.size).toBe(0);

  remote.failWrites = undefined;
  const online = await syncNotes(context, { local, remote, now: fixedNow });
  expect(online.summary).toMatchObject({ synced: 1, pending: 0, errors: 0 });
  expect(remote.notes.get(note.id)).toEqual(note);
});

test('edição usa compare-and-set contra a versão confirmada e vira conflito se o servidor mudou', async () => {
  const baseline = makeNote('cas-edit');
  const local = new MemoryLocalStore([baseline]);
  const remote = new MemoryRemoteStore([baseline]);
  await syncNotes(context, { local, remote, now: fixedNow });

  const edit = { ...baseline, body: 'editada aqui', updatedAt: '2026-09-11T10:00:00.000Z' };
  expect(await writeNote(context, edit, baseline, { local, remote, now: fixedNow })).toEqual({ status: 'synced' });
  expect(remote.notes.get(baseline.id)).toEqual(edit);
  expect((await local.getMetadata(context.userId, baseline.id))?.baselineHash).toBe(noteFingerprint(edit));

  const elsewhere = { ...edit, body: 'editada no celular', updatedAt: '2026-09-12T10:00:00.000Z' };
  remote.notes.set(baseline.id, elsewhere);
  const mine = { ...edit, body: 'editada de novo aqui', updatedAt: '2026-09-13T10:00:00.000Z' };
  expect(await writeNote(context, mine, edit, { local, remote, now: fixedNow })).toEqual({ status: 'conflict' });
  expect(remote.notes.get(baseline.id)).toEqual(elsewhere);
  expect((await local.listNotes(context))[0]).toEqual(mine);

  const review = await syncNotes(context, { local, remote, now: fixedNow });
  expect(review.conflicts[0]).toMatchObject({ kind: 'both-changed', local: mine, remote: elsewhere });
});

test('edição offline de nota pendente é enviada como inserção, não como update', async () => {
  const local = new MemoryLocalStore();
  const remote = new MemoryRemoteStore();
  const draft = makeNote('offline-then-edit');
  remote.failWrites = new Error('Failed to fetch');
  await writeNote(context, draft, undefined, { local, remote, now: fixedNow });
  remote.failWrites = undefined;

  const edited = { ...draft, body: 'corrigida', updatedAt: '2026-09-02T10:00:00.000Z' };
  expect(await writeNote(context, edited, draft, { local, remote, now: fixedNow })).toEqual({ status: 'synced' });
  expect(remote.updateCalls.get(draft.id)).toBeUndefined();
  expect(remote.notes.get(draft.id)).toEqual(edited);
});

test('recusa permanente desfaz a gravação local e é repassada', async () => {
  const baseline = makeNote('rejected-write');
  const local = new MemoryLocalStore([baseline]);
  const remote = new MemoryRemoteStore([baseline]);
  await syncNotes(context, { local, remote, now: fixedNow });
  const before = await local.getMetadata(context.userId, baseline.id);
  remote.writeError = new NotesWriteError('rejected', 'longa demais');
  remote.writesBeforeError = 0;

  const edit = { ...baseline, body: 'x'.repeat(20), updatedAt: '2026-09-11T10:00:00.000Z' };
  await expect(writeNote(context, edit, baseline, { local, remote, now: fixedNow })).rejects.toThrow('longa demais');
  expect(await local.listNotes(context)).toEqual([baseline]);
  expect(await local.getMetadata(context.userId, baseline.id)).toEqual(before);

  const fresh = makeNote('rejected-new');
  await expect(writeNote(context, fresh, undefined, { local, remote, now: fixedNow })).rejects.toThrow('longa demais');
  expect((await local.listNotes(context)).map(note => note.id)).toEqual([baseline.id]);
  expect(await local.getMetadata(context.userId, fresh.id)).toBeUndefined();
});

test('exclusão confirmada pelo usuário remove a nota e os metadados deste dispositivo', async () => {
  const note = makeNote('deleted-here', { body: 'segredo' });
  const local = new MemoryLocalStore([note]);
  const remote = new MemoryRemoteStore([note]);
  await syncNotes(context, { local, remote, now: fixedNow });
  remote.notes.delete(note.id);

  await forgetDeletedNote(context, note.id, local);

  expect(await local.listNotes(context)).toEqual([]);
  expect(await local.getMetadata(context.userId, note.id)).toBeUndefined();
  const next = await syncNotes(context, { local, remote, now: fixedNow });
  expect(next.summary.total).toBe(0);
});

test('IndexedDB: exportação omite exclusões aceitas; esquecer e limpar removem nota e metadados juntos', async ({ page }) => {
  await page.route('http://notes.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>notes</title>' }));
  await page.goto('http://notes.test/');
  const bundle = await build({
    entryPoints: [path.resolve(process.cwd(), 'apps/web/src/lib/local-notes.ts')],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'LocalNotesTest',
    write: false,
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const notes = {
    kept: makeNote('kept'),
    accepted: makeNote('accepted-deletion'),
    forgotten: makeNote('forgotten'),
    synced: makeNote('synced'),
    pending: makeNote('pending'),
    other: makeNote('other-user', { userId: 'user-b' }),
  };

  const result = await page.evaluate(async ({ notes, userId }) => {
    type Api = {
      saveNote(note: LocalNote): Promise<void>;
      saveNoteSyncMetadata(metadata: NoteSyncMetadata): Promise<void>;
      exportLocalNotes(userId: string): Promise<LocalNote[]>;
      forgetLocalNote(userId: string, noteId: string): Promise<void>;
      getNoteSyncMetadata(userId: string, noteId: string): Promise<NoteSyncMetadata | undefined>;
      pruneLocalNotes(userId: string, shouldRemove: (note: LocalNote, metadata?: NoteSyncMetadata) => boolean): Promise<{ removed: number; kept: Array<NoteSyncMetadata | undefined> }>;
      loadNotes(userId: string, gameId: string): Promise<LocalNote[]>;
    };
    const api = (globalThis as unknown as { LocalNotesTest: Api }).LocalNotesTest;
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('clube-do-jogo-local');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    for (const note of Object.values(notes)) await api.saveNote(note);
    const meta = (note: LocalNote, state: NoteSyncMetadata['state']) =>
      api.saveNoteSyncMetadata({ noteId: note.id, userId: note.userId, gameId: note.gameId, state });
    await meta(notes.accepted, 'accepted-remote-deletion');
    await meta(notes.forgotten, 'synced');
    await meta(notes.synced, 'synced');
    await meta(notes.pending, 'pending');
    await meta(notes.other, 'synced');

    const exported = (await api.exportLocalNotes(userId)).map(note => note.id).sort();
    await api.forgetLocalNote(userId, notes.forgotten.id);
    await api.forgetLocalNote(userId, notes.other.id);
    const forgottenMetadata = await api.getNoteSyncMetadata(userId, notes.forgotten.id);
    const pruned = await api.pruneLocalNotes(userId, (_note, metadata) => metadata?.state === 'synced');
    return {
      exported,
      forgottenMetadata: forgottenMetadata ?? null,
      pruned: { removed: pruned.removed, kept: pruned.kept.map(item => item?.state ?? 'none').sort() },
      remaining: (await api.loadNotes(userId, notes.kept.gameId)).map(note => note.id).sort(),
      otherUser: (await api.loadNotes('user-b', notes.other.gameId)).map(note => note.id),
    };
  }, { notes, userId: context.userId });

  expect(result.exported).toEqual(['forgotten', 'kept', 'pending', 'synced']);
  expect(result.forgottenMetadata).toBeNull();
  expect(result.pruned).toEqual({ removed: 1, kept: ['accepted-remote-deletion', 'none', 'pending'] });
  expect(result.remaining).toEqual(['accepted-deletion', 'kept', 'pending']);
  expect(result.otherUser).toEqual(['other-user']);
});

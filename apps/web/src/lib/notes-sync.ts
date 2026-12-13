import { noteImageColumns, writeNoteImageColumns, type DataSupabaseClient } from "@clube-do-jogo/data";
import {
  alignNoteImage,
  buildNotesSyncResult,
  noteFingerprint,
  noteSemanticFingerprint,
  notesMatch,
  toNoteConflict,
  type NoteSyncOutcome,
  type NotesConflictResolution,
  type NotesSyncItem,
  type NotesSyncResult,
} from "@clube-do-jogo/domain/notes-sync";
import { sameNoteImage } from "@clube-do-jogo/domain";
import type { LocalNote } from "./types";
import { isNetworkError, userErrorMessage } from "./user-errors";
import {
  forgetLocalNote,
  getNoteSyncMetadata,
  loadNotes,
  loadNoteSyncMetadata,
  pruneLocalNotes,
  saveNote,
  saveNoteSyncMetadata,
  type NoteConflictKind,
  type NoteSyncMetadata,
} from "./local-notes";

export {
  noteFingerprint,
  type NotesConflictResolution,
  type NotesSyncConflict,
  type NotesSyncItem,
  type NotesSyncResult,
} from "@clube-do-jogo/domain/notes-sync";

export interface NotesSyncContext {
  userId: string;
  gameId: string;
}

export interface NotesLocalStore {
  listNotes(context: NotesSyncContext): Promise<LocalNote[]>;
  saveNote(note: LocalNote): Promise<void>;
  listMetadata(context: NotesSyncContext): Promise<NoteSyncMetadata[]>;
  getMetadata(
    userId: string,
    noteId: string,
  ): Promise<NoteSyncMetadata | undefined>;
  saveMetadata(metadata: NoteSyncMetadata): Promise<void>;
  forget(userId: string, noteId: string): Promise<void>;
}

export interface NotesRemoteUpdateOptions {
  preserveImage?: boolean;
}

export interface NotesRemoteStore {
  list(context: NotesSyncContext): Promise<LocalNote[]>;
  get(context: NotesSyncContext, noteId: string): Promise<LocalNote | null>;
  insert(note: LocalNote): Promise<LocalNote>;
  update(
    note: LocalNote,
    expectedRemoteUpdatedAt: string,
    options?: NotesRemoteUpdateOptions,
  ): Promise<LocalNote | null>;
}

export interface NotesSyncStores {
  local?: NotesLocalStore;
  remote: NotesRemoteStore;
  now?: () => string;
}

export interface NotesSyncOptions {
  retryRejected?: boolean;
}

export type NotesWriteErrorKind = "rate-limited" | "rejected";

export class NotesWriteError extends Error {
  readonly kind: NotesWriteErrorKind;

  constructor(kind: NotesWriteErrorKind, message: string) {
    super(message);
    this.name = "NotesWriteError";
    this.kind = kind;
  }
}

interface WriteGate {
  blocked?: NotesWriteError;
  retryRejected: boolean;
}

interface SyncOneStores {
  local: NotesLocalStore;
  remote: NotesRemoteStore;
  now: string;
  gate: WriteGate;
}

const indexedDbNotesStore: NotesLocalStore = {
  listNotes: (context) => loadNotes(context.userId, context.gameId),
  saveNote,
  listMetadata: (context) =>
    loadNoteSyncMetadata(context.userId, context.gameId),
  getMetadata: getNoteSyncMetadata,
  saveMetadata: saveNoteSyncMetadata,
  forget: forgetLocalNote,
};

function preserveRemoteImageKey(
  local: LocalNote,
  remote: LocalNote | null | undefined,
): LocalNote {
  return remote?.imageKey && !local.imageKey && sameNoteImage(local, remote)
    ? alignNoteImage(local, remote)
    : local;
}

function canPreserveImage(local: LocalNote, reference: LocalNote): boolean {
  return (
    sameNoteImage(local, reference) &&
    (!local.imageKey || local.imageKey === reference.imageKey)
  );
}

function assertScope(note: LocalNote, context: NotesSyncContext) {
  if (note.userId !== context.userId || note.gameId !== context.gameId) {
    throw new Error(
      `Anotação ${note.id} fora do usuário ou jogo da sincronização.`,
    );
  }
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error)
    return String(error.message);
  return String(error || "Falha desconhecida ao sincronizar a anotação.");
}

async function markConfirmed(
  localStore: NotesLocalStore,
  note: LocalNote,
  confirmedRemote: LocalNote,
  now: string,
) {
  assertScope(confirmedRemote, { userId: note.userId, gameId: note.gameId });
  if (!notesMatch(note, confirmedRemote)) {
    throw new Error(
      `O servidor não confirmou integralmente a anotação ${note.id}.`,
    );
  }
  await localStore.saveMetadata({
    noteId: note.id,
    userId: note.userId,
    gameId: note.gameId,
    state: "synced",
    localHash: noteFingerprint(note),
    baselineHash: noteFingerprint(alignNoteImage(confirmedRemote, note)),
    baselineSemanticHash: noteSemanticFingerprint(confirmedRemote),
    baselineUpdatedAt: confirmedRemote.updatedAt,
    attemptedAt: now,
    confirmedAt: now,
  });
}

async function markPending(
  localStore: NotesLocalStore,
  note: LocalNote,
  previous: NoteSyncMetadata | undefined,
  now: string,
  lastError?: string,
) {
  await localStore.saveMetadata({
    ...previous,
    noteId: note.id,
    userId: note.userId,
    gameId: note.gameId,
    state: "pending",
    localHash: noteFingerprint(note),
    attemptedAt: now,
    lastError,
    rejectedHash: undefined,
    conflict: undefined,
  });
}

async function deferWrite(
  local: LocalNote,
  metadata: NoteSyncMetadata | undefined,
  stores: SyncOneStores,
  source: NotesSyncItem["source"],
): Promise<NoteSyncOutcome | undefined> {
  if (
    !stores.gate.retryRejected &&
    metadata?.state === "error" &&
    metadata.rejectedHash &&
    metadata.rejectedHash === noteFingerprint(local)
  ) {
    return {
      note: local,
      item: {
        noteId: local.id,
        status: "error",
        source,
        error: metadata.lastError,
      },
    };
  }
  const blocked = stores.gate.blocked;
  if (!blocked) return undefined;
  await markPending(stores.local, local, metadata, stores.now, blocked.message);
  return {
    note: local,
    item: {
      noteId: local.id,
      status: "pending",
      source,
      error: blocked.message,
    },
  };
}

async function persistConflict(
  localStore: NotesLocalStore,
  local: LocalNote,
  kind: NoteConflictKind,
  remote: LocalNote | undefined,
  previous: NoteSyncMetadata | undefined,
  now: string,
) {
  await localStore.saveMetadata({
    noteId: local.id,
    userId: local.userId,
    gameId: local.gameId,
    state: "conflict",
    localHash: noteFingerprint(local),
    baselineHash: previous?.baselineHash,
    baselineSemanticHash: previous?.baselineSemanticHash,
    baselineUpdatedAt: previous?.baselineUpdatedAt,
    attemptedAt: now,
    confirmedAt: previous?.confirmedAt,
    conflict: { kind, detectedAt: now, remote },
  });
  return toNoteConflict(local, kind, remote);
}

async function markError(
  localStore: NotesLocalStore,
  local: LocalNote,
  previous: NoteSyncMetadata | undefined,
  error: unknown,
  now: string,
) {
  const message = errorMessage(error);
  const localHash = noteFingerprint(local);
  try {
    await localStore.saveMetadata({
      ...previous,
      noteId: local.id,
      userId: local.userId,
      gameId: local.gameId,
      state: "error",
      localHash,
      attemptedAt: now,
      lastError: message,
      rejectedHash:
        error instanceof NotesWriteError && error.kind === "rejected"
          ? localHash
          : undefined,
    });
  } catch {}
  return message;
}

async function syncOne(
  context: NotesSyncContext,
  local: LocalNote | undefined,
  remote: LocalNote | undefined,
  metadata: NoteSyncMetadata | undefined,
  stores: SyncOneStores,
): Promise<NoteSyncOutcome> {
  const source = local && remote ? "both" : local ? "local" : "remote";

  if (
    (local &&
      (local.userId !== context.userId || local.gameId !== context.gameId)) ||
    (remote &&
      (remote.userId !== context.userId || remote.gameId !== context.gameId))
  ) {
    const noteId = local?.id || remote?.id || "desconhecida";
    return {
      item: {
        noteId,
        status: "error",
        source,
        error: `Anotação ${noteId} fora do usuário ou jogo da sincronização.`,
      },
    };
  }

  try {
    if (local) assertScope(local, context);
    if (remote) assertScope(remote, context);

    if (!local && remote) {
      await stores.local.saveNote(remote);
      await markConfirmed(stores.local, remote, remote, stores.now);
      return {
        note: remote,
        item: { noteId: remote.id, status: "synced", source },
      };
    }

    if (!local) throw new Error("Metadado órfão sem nota local ou remota.");

    const localHash = noteFingerprint(local);
    if (!remote) {
      if (
        metadata?.state === "accepted-remote-deletion" &&
        metadata.localHash === localHash
      ) {
        return { item: { noteId: local.id, status: "synced", source } };
      }

      if (metadata?.baselineHash) {
        const conflict = await persistConflict(
          stores.local,
          local,
          "remote-deleted",
          undefined,
          metadata,
          stores.now,
        );
        return {
          note: local,
          item: { noteId: local.id, status: "conflict", source },
          conflict,
        };
      }

      const deferred = await deferWrite(local, metadata, stores, source);
      if (deferred) return deferred;

      try {
        await markPending(stores.local, local, metadata, stores.now);
        const inserted = await stores.remote.insert(local);
        await markConfirmed(stores.local, local, inserted, stores.now);
        return {
          note: local,
          item: { noteId: local.id, status: "synced", source },
        };
      } catch (insertError) {
        if (insertError instanceof NotesWriteError) throw insertError;
        let found: LocalNote | null;
        try {
          found = await stores.remote.get(context, local.id);
        } catch {
          throw insertError;
        }
        if (found) {
          assertScope(found, context);
          if (notesMatch(local, found)) {
            const synced = preserveRemoteImageKey(local, found);
            if (synced !== local) await stores.local.saveNote(synced);
            await markConfirmed(stores.local, synced, found, stores.now);
            return {
              note: synced,
              item: { noteId: synced.id, status: "synced", source },
            };
          }
          const conflict = await persistConflict(
            stores.local,
            local,
            "different-without-baseline",
            found,
            metadata,
            stores.now,
          );
          return {
            note: local,
            item: { noteId: local.id, status: "conflict", source: "both" },
            conflict,
          };
        }
        throw insertError;
      }
    }

    const remoteHash = noteFingerprint(alignNoteImage(remote, local));
    if (localHash === remoteHash) {
      const synced =
        remote.imageKey && !local.imageKey && sameNoteImage(local, remote)
          ? remote
          : local;
      if (synced !== local) await stores.local.saveNote(synced);
      await markConfirmed(stores.local, synced, remote, stores.now);
      return {
        note: synced,
        item: { noteId: synced.id, status: "synced", source },
      };
    }

    if (!metadata?.baselineHash) {
      const conflict = await persistConflict(
        stores.local,
        local,
        "different-without-baseline",
        remote,
        metadata,
        stores.now,
      );
      return {
        note: local,
        item: { noteId: local.id, status: "conflict", source },
        conflict,
      };
    }

    const localChanged = metadata.baselineSemanticHash
      ? noteSemanticFingerprint(local) !== metadata.baselineSemanticHash
      : localHash !== metadata.baselineHash;
    const remoteChanged = metadata.baselineSemanticHash
      ? noteSemanticFingerprint(remote) !== metadata.baselineSemanticHash
      : remoteHash !== metadata.baselineHash;

    if (!localChanged && remoteChanged) {
      await stores.local.saveNote(remote);
      await markConfirmed(stores.local, remote, remote, stores.now);
      return {
        note: remote,
        item: { noteId: remote.id, status: "synced", source },
      };
    }

    if (localChanged && !remoteChanged) {
      const nextLocal = preserveRemoteImageKey(local, remote);
      const preserveImage = canPreserveImage(local, remote);
      const deferred = await deferWrite(nextLocal, metadata, stores, source);
      if (deferred) return deferred;
      await markPending(stores.local, nextLocal, metadata, stores.now);
      const updated = await stores.remote.update(
        nextLocal,
        remote.updatedAt,
        preserveImage ? { preserveImage: true } : undefined,
      );
      if (updated) {
        const synced = preserveRemoteImageKey(nextLocal, updated);
        if (synced !== local) await stores.local.saveNote(synced);
        await markConfirmed(stores.local, synced, updated, stores.now);
        return {
          note: synced,
          item: { noteId: synced.id, status: "synced", source },
        };
      }

      const current = await stores.remote.get(context, local.id);
      if (!current) {
        const conflict = await persistConflict(
          stores.local,
          local,
          "remote-deleted",
          undefined,
          metadata,
          stores.now,
        );
        return {
          note: local,
          item: { noteId: local.id, status: "conflict", source: "local" },
          conflict,
        };
      }
      assertScope(current, context);
      if (notesMatch(local, current)) {
        const synced = preserveRemoteImageKey(local, current);
        if (synced !== local) await stores.local.saveNote(synced);
        await markConfirmed(stores.local, synced, current, stores.now);
        return {
          note: synced,
          item: { noteId: synced.id, status: "synced", source },
        };
      }
      const conflict = await persistConflict(
        stores.local,
        local,
        "both-changed",
        current,
        metadata,
        stores.now,
      );
      return {
        note: local,
        item: { noteId: local.id, status: "conflict", source },
        conflict,
      };
    }

    const conflict = await persistConflict(
      stores.local,
      local,
      "both-changed",
      remote,
      metadata,
      stores.now,
    );
    return {
      note: local,
      item: { noteId: local.id, status: "conflict", source },
      conflict,
    };
  } catch (error) {
    const recoverable = local || remote;
    if (!recoverable) throw error;
    if (
      local &&
      error instanceof NotesWriteError &&
      error.kind === "rate-limited"
    ) {
      stores.gate.blocked ??= error;
      try {
        await markPending(
          stores.local,
          local,
          metadata,
          stores.now,
          error.message,
        );
      } catch {}
      return {
        note: local,
        item: {
          noteId: local.id,
          status: "pending",
          source,
          error: error.message,
        },
      };
    }
    const message = local
      ? await markError(stores.local, local, metadata, error, stores.now)
      : errorMessage(error);
    return {
      note: recoverable,
      item: { noteId: recoverable.id, status: "error", source, error: message },
    };
  }
}

export async function syncNotes(
  context: NotesSyncContext,
  stores: NotesSyncStores,
  options: NotesSyncOptions = {},
): Promise<NotesSyncResult> {
  const localStore = stores.local || indexedDbNotesStore;
  const now = (stores.now || (() => new Date().toISOString()))();
  const [localNotes, metadataRecords] = await Promise.all([
    localStore.listNotes(context),
    localStore.listMetadata(context),
  ]);

  let remoteNotes: LocalNote[];
  try {
    remoteNotes = await stores.remote.list(context);
    for (const note of remoteNotes) assertScope(note, context);
  } catch (error) {
    const results = localNotes
      .filter(
        (note) =>
          note.userId === context.userId && note.gameId === context.gameId,
      )
      .map<NoteSyncOutcome>((note) => {
        const metadata = metadataRecords.find(
          (record) => record.noteId === note.id,
        );
        if (metadata?.state === "accepted-remote-deletion") {
          return {
            item: { noteId: note.id, status: "synced", source: "local" },
          };
        }
        if (metadata?.state === "conflict" && metadata.conflict) {
          return {
            note,
            item: {
              noteId: note.id,
              status: "conflict",
              source: metadata.conflict.remote ? "both" : "local",
            },
            conflict: toNoteConflict(
              note,
              metadata.conflict.kind,
              metadata.conflict.remote,
            ),
          };
        }
        return {
          note,
          item: {
            noteId: note.id,
            status: "error",
            source: "local",
            error: errorMessage(error),
          },
        };
      });
    return buildNotesSyncResult(results, errorMessage(error));
  }

  const localById = new Map(localNotes.map((note) => [note.id, note]));
  const remoteById = new Map(remoteNotes.map((note) => [note.id, note]));
  const metadataById = new Map(
    metadataRecords.map((metadata) => [metadata.noteId, metadata]),
  );
  const ids = [...new Set([...localById.keys(), ...remoteById.keys()])];
  const syncStores: SyncOneStores = {
    local: localStore,
    remote: stores.remote,
    now,
    gate: { retryRejected: Boolean(options.retryRejected) },
  };
  const results: NoteSyncOutcome[] = [];
  for (const id of ids) {
    results.push(
      await syncOne(
        context,
        localById.get(id),
        remoteById.get(id),
        metadataById.get(id),
        syncStores,
      ),
    );
  }
  return buildNotesSyncResult(results);
}

export class StaleNoteConflictError extends Error {
  readonly noteId: string;

  constructor(noteId: string) {
    super(
      "A anotação mudou depois que as versões foram exibidas. Revise as versões atualizadas.",
    );
    this.name = "StaleNoteConflictError";
    this.noteId = noteId;
  }
}

export async function resolveNoteConflict(
  context: NotesSyncContext,
  noteId: string,
  resolution: NotesConflictResolution,
  stores: NotesSyncStores,
): Promise<LocalNote | null> {
  const localStore = stores.local || indexedDbNotesStore;
  const now = (stores.now || (() => new Date().toISOString()))();
  const [localNotes, metadata, currentRemote] = await Promise.all([
    localStore.listNotes(context),
    localStore.getMetadata(context.userId, noteId),
    stores.remote.get(context, noteId),
  ]);
  const local = localNotes.find((note) => note.id === noteId);
  if (!local || metadata?.state !== "conflict" || !metadata.conflict) {
    throw new Error("Este conflito já foi resolvido. Atualize as anotações.");
  }
  assertScope(local, context);
  if (currentRemote) assertScope(currentRemote, context);
  const kind = metadata.conflict.kind;

  if (resolution === "accept-remote-deletion") {
    if (kind !== "remote-deleted" || currentRemote)
      throw new StaleNoteConflictError(noteId);
    await localStore.saveMetadata({
      ...metadata,
      state: "accepted-remote-deletion",
      localHash: noteFingerprint(local),
      attemptedAt: now,
      confirmedAt: now,
      lastError: undefined,
      conflict: undefined,
    });
    return null;
  }

  if (resolution === "restore-local") {
    if (kind !== "remote-deleted" || currentRemote)
      throw new StaleNoteConflictError(noteId);
    let inserted: LocalNote;
    try {
      inserted = await stores.remote.insert(local);
    } catch (error) {
      if (error instanceof NotesWriteError) throw error;
      const found = await stores.remote.get(context, noteId);
      if (!found || !notesMatch(local, found)) throw error;
      inserted = found;
    }
    const synced = preserveRemoteImageKey(local, inserted);
    if (synced !== local) await localStore.saveNote(synced);
    await markConfirmed(localStore, synced, inserted, now);
    return synced;
  }

  if (
    kind === "remote-deleted" ||
    !metadata.conflict.remote ||
    !currentRemote
  ) {
    throw new StaleNoteConflictError(noteId);
  }
  if (!notesMatch(metadata.conflict.remote, currentRemote))
    throw new StaleNoteConflictError(noteId);

  if (resolution === "use-remote") {
    await localStore.saveNote(currentRemote);
    await markConfirmed(localStore, currentRemote, currentRemote, now);
    return currentRemote;
  }

  if (resolution !== "use-local")
    throw new Error("Escolha uma das opções exibidas para resolver o conflito.");
  const nextLocal = preserveRemoteImageKey(local, currentRemote);
  const preserveImage = canPreserveImage(local, currentRemote);
  const updated = await stores.remote.update(
    nextLocal,
    currentRemote.updatedAt,
    preserveImage ? { preserveImage: true } : undefined,
  );
  if (!updated) throw new StaleNoteConflictError(noteId);
  const synced = preserveRemoteImageKey(nextLocal, updated);
  if (synced !== local) await localStore.saveNote(synced);
  await markConfirmed(localStore, synced, updated, now);
  return synced;
}

export type NoteWriteResult =
  | { status: "synced" }
  | { status: "pending"; error: string }
  | { status: "conflict" };

export async function writeNote(
  context: NotesSyncContext,
  note: LocalNote,
  previous: LocalNote | undefined,
  stores: NotesSyncStores,
): Promise<NoteWriteResult> {
  assertScope(note, context);
  const localStore = stores.local || indexedDbNotesStore;
  const now = (stores.now || (() => new Date().toISOString()))();
  let metadata: NoteSyncMetadata | undefined;
  let staged = false;
  try {
    metadata = await localStore.getMetadata(context.userId, note.id);
    if (
      metadata?.baselineHash &&
      !metadata.baselineSemanticHash &&
      previous &&
      noteFingerprint(previous) === metadata.baselineHash
    ) {
      metadata = {
        ...metadata,
        baselineSemanticHash: noteSemanticFingerprint(previous),
      };
    }
    await localStore.saveNote(note);
    await markPending(localStore, note, metadata, now);
    staged = true;
  } catch {
  }

  const confirm = async (
    saved: LocalNote,
    remote: LocalNote,
  ): Promise<NoteWriteResult> => {
    assertScope(remote, context);
    const aligned = preserveRemoteImageKey(saved, remote);
    if (!notesMatch(aligned, remote))
      throw new Error("O servidor não confirmou integralmente a anotação.");
    if (staged) {
      if (aligned !== note) await localStore.saveNote(aligned);
      await markConfirmed(localStore, aligned, remote, now);
    }
    return { status: "synced" };
  };

  const expectedRemoteUpdatedAt = staged
    ? metadata?.baselineHash
      ? metadata.baselineUpdatedAt
      : undefined
    : previous?.updatedAt;

  try {
    if (expectedRemoteUpdatedAt) {
      let noteToWrite = preserveRemoteImageKey(note, previous);
      const previousMatchesBaseline = Boolean(
        previous &&
          (staged
            ? metadata?.baselineHash &&
              (metadata.baselineSemanticHash
                ? noteSemanticFingerprint(previous) ===
                  metadata.baselineSemanticHash
                : noteFingerprint(previous) === metadata.baselineHash)
            : true),
      );
      let preserveImage =
        previousMatchesBaseline && canPreserveImage(noteToWrite, previous!);
      if (
        !previousMatchesBaseline &&
        noteToWrite.imageDataUrl &&
        !noteToWrite.imageKey
      ) {
        const current = await stores.remote.get(context, note.id);
        if (!current) return { status: "conflict" };
        assertScope(current, context);
        preserveImage = canPreserveImage(noteToWrite, current);
        noteToWrite = preserveRemoteImageKey(noteToWrite, current);
      }
      const updated = await stores.remote.update(
        noteToWrite,
        expectedRemoteUpdatedAt,
        preserveImage ? { preserveImage: true } : undefined,
      );
      return updated ? await confirm(noteToWrite, updated) : { status: "conflict" };
    }
    try {
      return await confirm(note, await stores.remote.insert(note));
    } catch (insertError) {
      if (insertError instanceof NotesWriteError || isNetworkError(insertError))
        throw insertError;
      let found: LocalNote | null;
      try {
        found = await stores.remote.get(context, note.id);
      } catch {
        throw insertError;
      }
      if (!found) throw insertError;
      assertScope(found, context);
      return notesMatch(note, found)
        ? await confirm(preserveRemoteImageKey(note, found), found)
        : { status: "conflict" };
    }
  } catch (error) {
    if (
      error instanceof NotesWriteError &&
      error.kind === "rejected" &&
      staged
    ) {
      try {
        if (previous) {
          await localStore.saveNote(previous);
          if (metadata) await localStore.saveMetadata(metadata);
        } else await localStore.forget(context.userId, note.id);
      } catch {}
    }
    if (!staged || (error instanceof NotesWriteError && error.kind === "rejected"))
      throw error;
    const message = errorMessage(error);
    try {
      await markPending(localStore, note, metadata, now, message);
    } catch {}
    return { status: "pending", error: message };
  }
}

export async function forgetDeletedNote(
  context: NotesSyncContext,
  noteId: string,
  localStore: NotesLocalStore = indexedDbNotesStore,
) {
  await localStore.forget(context.userId, noteId);
}

export async function clearSyncedLocalNotes(
  userId: string,
): Promise<{ removed: number; unsynced: number }> {
  const { removed, kept } = await pruneLocalNotes(
    userId,
    (note, metadata) =>
      metadata?.state === "synced" &&
      metadata.localHash === noteFingerprint(note),
  );
  return {
    removed,
    unsynced: kept.filter(
      (metadata) => metadata?.state !== "accepted-remote-deletion",
    ).length,
  };
}

interface GameNoteRow {
  id: string;
  user_id: string;
  game_id: string;
  body: string;
  image_data_url: string | null;
  image_key?: string | null;
  created_at: string;
  updated_at: string;
}

function fromGameNoteRow(row: GameNoteRow): LocalNote {
  return {
    id: row.id,
    userId: row.user_id,
    gameId: row.game_id,
    body: row.body,
    imageDataUrl: row.image_data_url || undefined,
    ...(row.image_key ? { imageKey: row.image_key } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toGameNoteRow(note: LocalNote) {
  return {
    id: note.id,
    user_id: note.userId,
    game_id: note.gameId,
    body: note.body,
    ...noteImageColumns(note, "insert"),
    created_at: note.createdAt,
    updated_at: note.updatedAt,
  };
}

interface SupabaseErrorLike {
  message?: string;
  code?: string;
}

const RATE_LIMIT_PATTERN = /too many changes/i;
const IMAGE_REJECTED_PATTERN = /image of up to 4 MB|note_image_invalid/i;
const IMAGE_TOO_LARGE_PATTERN = /note_image_too_large/i;
const IMAGE_QUOTA_PATTERN = /note_image_quota_exceeded/i;
const BODY_LIMIT_PATTERN = /game_notes_body_check/i;
const EMPTY_NOTE_PATTERN = /game_notes_check/i;
export { NOTE_BODY_MAX_LENGTH } from "@clube-do-jogo/domain";

const WRITE_MESSAGES = {
  rateLimited:
    "Muitas alterações de anotações em pouco tempo. Aguarde um minuto e tente novamente.",
  image: "Use uma imagem PNG, JPEG, WebP ou GIF.",
  imageTooLarge: "A imagem ficou grande demais. Escolha outra imagem.",
  imageQuota:
    "Suas anotações já usam o limite de 50 MB em imagens. Exclua imagens antigas para anexar novas.",
  bodyLimit: "A anotação pode ter até 10.000 caracteres.",
  empty: "Escreva um texto ou anexe uma imagem.",
  rejected: "O servidor recusou esta anotação. Revise o texto e a imagem.",
};
const MEMBER_MESSAGES = new Set(Object.values(WRITE_MESSAGES));

export function memberNoteSyncMessage(message: string | undefined) {
  if (!message) return undefined;
  if (MEMBER_MESSAGES.has(message)) return message;
  return userErrorMessage(
    { message },
    "Não foi possível sincronizar agora. Tente novamente em instantes.",
  );
}

export function classifyNotesWriteError(error: SupabaseErrorLike): Error {
  const message = error.message || "";
  if (RATE_LIMIT_PATTERN.test(message)) {
    return new NotesWriteError("rate-limited", WRITE_MESSAGES.rateLimited);
  }
  if (IMAGE_REJECTED_PATTERN.test(message)) {
    return new NotesWriteError("rejected", WRITE_MESSAGES.image);
  }
  if (IMAGE_TOO_LARGE_PATTERN.test(message)) {
    return new NotesWriteError("rejected", WRITE_MESSAGES.imageTooLarge);
  }
  if (IMAGE_QUOTA_PATTERN.test(message)) {
    return new NotesWriteError("rejected", WRITE_MESSAGES.imageQuota);
  }
  if (BODY_LIMIT_PATTERN.test(message)) {
    return new NotesWriteError("rejected", WRITE_MESSAGES.bodyLimit);
  }
  if (EMPTY_NOTE_PATTERN.test(message)) {
    return new NotesWriteError("rejected", WRITE_MESSAGES.empty);
  }
  if (error.code && /^2[23]/.test(error.code) && error.code !== "23505") {
    return new NotesWriteError("rejected", WRITE_MESSAGES.rejected);
  }
  return new Error(message || "Falha do Supabase ao sincronizar anotação.");
}

function throwIfSupabaseError(error: SupabaseErrorLike | null) {
  if (error)
    throw new Error(
      error.message || "Falha do Supabase ao sincronizar anotação.",
    );
}

function throwIfSupabaseWriteError(error: SupabaseErrorLike | null) {
  if (error) throw classifyNotesWriteError(error);
}

const NOTE_LIST_COLUMNS = "id,user_id,game_id,body,created_at,updated_at";
const NOTE_LIST_COLUMNS_WITH_KEY = "id,user_id,game_id,body,image_key,created_at,updated_at";
const FULL_ROWS_CHUNK = 40;

type GameNoteSummaryRow = Omit<GameNoteRow, "image_data_url" | "image_key"> & {
  image_key?: string | null;
};

function missingSelectImageKey(error: SupabaseErrorLike | null) {
  return Boolean(
    error &&
      (error.code === "42703" || error.code === "PGRST204") &&
      /image_key/.test(error.message || ""),
  );
}

async function confirmedLocalNotes(
  localStore: NotesLocalStore,
  context: NotesSyncContext,
) {
  try {
    const [notes, metadata] = await Promise.all([
      localStore.listNotes(context),
      localStore.listMetadata(context),
    ]);
    const metadataById = new Map(metadata.map((item) => [item.noteId, item]));
    return new Map(
      notes.flatMap((note) => {
        const record = metadataById.get(note.id);
        return record?.state === "synced" &&
          record.baselineHash &&
          record.localHash === noteFingerprint(note)
          ? [[note.id, { note, baselineHash: record.baselineHash }] as const]
          : [];
      }),
    );
  } catch {
    return new Map<string, { note: LocalNote; baselineHash: string }>();
  }
}

export function createSupabaseNotesRemote(
  supabase: DataSupabaseClient,
  localStore: NotesLocalStore = indexedDbNotesStore,
): NotesRemoteStore {
  return {
    async list(context) {
      const rows: GameNoteSummaryRow[] = [];
      const pageSize = 500;
      let useImageKeyColumn = true;
      for (let start = 0; ; start += pageSize) {
        const readPage = (withKey: boolean) =>
          supabase
            .from("game_notes")
            .select(withKey ? NOTE_LIST_COLUMNS_WITH_KEY : NOTE_LIST_COLUMNS)
            .eq("user_id", context.userId)
            .eq("game_id", context.gameId)
            .order("created_at")
            .order("id")
            .range(start, start + pageSize - 1);
        let { data, error } = await readPage(useImageKeyColumn);
        if (useImageKeyColumn && missingSelectImageKey(error)) {
          useImageKeyColumn = false;
          ({ data, error } = await readPage(false));
        }
        throwIfSupabaseError(error);
        const page = (data || []) as unknown as GameNoteSummaryRow[];
        rows.push(...page);
        if (page.length < pageSize) break;
      }
      const confirmed = await confirmedLocalNotes(localStore, context);
      const notes = new Map<string, LocalNote>();
      const missing: string[] = [];
      for (const row of rows) {
        const local = confirmed.get(row.id);
        if (local) {
          const remoteKey = row.image_key || null;
          const candidate = fromGameNoteRow({
            ...row,
            image_data_url: remoteKey ? null : local.note.imageDataUrl || null,
            image_key: remoteKey ?? (!useImageKeyColumn ? local.note.imageKey || null : null),
          });
          if (
            noteFingerprint(alignNoteImage(candidate, local.note)) ===
            local.baselineHash
          ) {
            notes.set(row.id, candidate);
            continue;
          }
        }
        missing.push(row.id);
      }
      for (let start = 0; start < missing.length; start += FULL_ROWS_CHUNK) {
        const { data, error } = await supabase
          .from("game_notes")
          .select("*")
          .eq("user_id", context.userId)
          .eq("game_id", context.gameId)
          .in("id", missing.slice(start, start + FULL_ROWS_CHUNK));
        throwIfSupabaseError(error);
        for (const row of (data || []) as GameNoteRow[])
          notes.set(row.id, fromGameNoteRow(row));
      }
      return rows.flatMap((row) => {
        const note = notes.get(row.id);
        return note ? [note] : [];
      });
    },
    async get(context, noteId) {
      const { data, error } = await supabase
        .from("game_notes")
        .select("*")
        .eq("id", noteId)
        .eq("user_id", context.userId)
        .eq("game_id", context.gameId)
        .maybeSingle();
      throwIfSupabaseError(error);
      return data ? fromGameNoteRow(data as GameNoteRow) : null;
    },
    async insert(note) {
      const { data, error } = await supabase
        .from("game_notes")
        .insert(toGameNoteRow(note))
        .select("*")
        .single();
      throwIfSupabaseWriteError(error);
      return fromGameNoteRow(data as GameNoteRow);
    },
    async update(note, expectedRemoteUpdatedAt, options) {
      if (options?.preserveImage) {
        const { data, error } = await supabase
          .from("game_notes")
          .update({
            body: note.body,
            created_at: note.createdAt,
            updated_at: note.updatedAt,
          })
          .eq("id", note.id)
          .eq("user_id", note.userId)
          .eq("game_id", note.gameId)
          .eq("updated_at", expectedRemoteUpdatedAt)
          .select("*");
        throwIfSupabaseWriteError(error);
        const rows = (data || []) as GameNoteRow[];
        return rows[0] ? fromGameNoteRow(rows[0]) : null;
      }
      const { data, error } = await writeNoteImageColumns(noteImageColumns(note, "update"), (columns) =>
        supabase
          .from("game_notes")
          .update({
            body: note.body,
            ...columns,
            created_at: note.createdAt,
            updated_at: note.updatedAt,
          })
          .eq("id", note.id)
          .eq("user_id", note.userId)
          .eq("game_id", note.gameId)
          .eq("updated_at", expectedRemoteUpdatedAt)
          .select("*"),
      );
      throwIfSupabaseWriteError(error);
      const rows = (data || []) as GameNoteRow[];
      return rows[0] ? fromGameNoteRow(rows[0]) : null;
    },
  };
}

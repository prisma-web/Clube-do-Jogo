import type { DataSupabaseClient } from "@clube-do-jogo/data";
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
  /** Removes the note and its metadata (a deletion the user made and the server confirmed). */
  forget(userId: string, noteId: string): Promise<void>;
}

export interface NotesRemoteStore {
  list(context: NotesSyncContext): Promise<LocalNote[]>;
  get(context: NotesSyncContext, noteId: string): Promise<LocalNote | null>;
  insert(note: LocalNote): Promise<LocalNote>;
  update(
    note: LocalNote,
    expectedRemoteUpdatedAt: string,
  ): Promise<LocalNote | null>;
}

export interface NotesSyncStores {
  local?: NotesLocalStore;
  remote: NotesRemoteStore;
  now?: () => string;
}

export interface NotesSyncOptions {
  /** Explicit user retry: also resend notes whose current version the server already rejected. */
  retryRejected?: boolean;
}

export type NotesWriteErrorKind = "rate-limited" | "rejected";

/**
 * A write the server refused on purpose (guard_personal_payload): `rate-limited` is transient and
 * stops further writes in the same sync; `rejected` is permanent for that exact note version.
 */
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

export type NotesConflictResolution =
  | "use-local"
  | "use-remote"
  | "restore-local"
  | "accept-remote-deletion";

export interface NotesSyncConflict {
  noteId: string;
  kind: NoteConflictKind;
  local: LocalNote;
  remote?: LocalNote;
  resolutions: NotesConflictResolution[];
}

export interface NotesSyncItem {
  noteId: string;
  status: "pending" | "synced" | "conflict" | "error";
  source: "local" | "remote" | "both";
  error?: string;
}

export interface NotesSyncResult {
  notes: LocalNote[];
  items: NotesSyncItem[];
  conflicts: NotesSyncConflict[];
  summary: {
    total: number;
    pending: number;
    synced: number;
    conflicts: number;
    errors: number;
  };
  remoteReadError?: string;
}

interface SyncOneResult {
  note?: LocalNote;
  item: NotesSyncItem;
  conflict?: NotesSyncConflict;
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

function normalizedTimestamp(value: string) {
  const milliseconds = Date.parse(value);
  return Number.isNaN(milliseconds)
    ? value
    : new Date(milliseconds).toISOString();
}

function canonicalNote(note: LocalNote) {
  return JSON.stringify([
    note.id,
    note.userId,
    note.gameId,
    note.body,
    note.imageDataUrl ?? null,
    normalizedTimestamp(note.createdAt),
    normalizedTimestamp(note.updatedAt),
  ]);
}

export function noteFingerprint(note: LocalNote) {
  const input = canonicalNote(note);
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `v1:${(first >>> 0).toString(16).padStart(8, "0")}${(second >>> 0).toString(16).padStart(8, "0")}:${input.length}`;
}

function notesMatch(left: LocalNote, right: LocalNote) {
  return noteFingerprint(left) === noteFingerprint(right);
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

function conflictResolutions(
  kind: NoteConflictKind,
): NotesConflictResolution[] {
  return kind === "remote-deleted"
    ? ["restore-local", "accept-remote-deletion"]
    : ["use-local", "use-remote"];
}

function toConflict(
  local: LocalNote,
  kind: NoteConflictKind,
  remote?: LocalNote,
): NotesSyncConflict {
  return {
    noteId: local.id,
    kind,
    local,
    remote,
    resolutions: conflictResolutions(kind),
  };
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
    baselineHash: noteFingerprint(confirmedRemote),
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

/** Avoids a request that is known to fail: a rejected version, or any write after a rate limit. */
async function deferWrite(
  local: LocalNote,
  metadata: NoteSyncMetadata | undefined,
  stores: SyncOneStores,
  source: NotesSyncItem["source"],
): Promise<SyncOneResult | undefined> {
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
    baselineUpdatedAt: previous?.baselineUpdatedAt,
    attemptedAt: now,
    confirmedAt: previous?.confirmedAt,
    conflict: { kind, detectedAt: now, remote },
  });
  return toConflict(local, kind, remote);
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
): Promise<SyncOneResult> {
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
        // The guard trigger refused the row, so it was never committed.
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
            await markConfirmed(stores.local, local, found, stores.now);
            return {
              note: local,
              item: { noteId: local.id, status: "synced", source },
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

    const remoteHash = noteFingerprint(remote);
    if (localHash === remoteHash) {
      await markConfirmed(stores.local, local, remote, stores.now);
      return {
        note: local,
        item: { noteId: local.id, status: "synced", source },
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

    const localChanged = localHash !== metadata.baselineHash;
    const remoteChanged = remoteHash !== metadata.baselineHash;

    if (!localChanged && remoteChanged) {
      await stores.local.saveNote(remote);
      await markConfirmed(stores.local, remote, remote, stores.now);
      return {
        note: remote,
        item: { noteId: remote.id, status: "synced", source },
      };
    }

    if (localChanged && !remoteChanged) {
      const deferred = await deferWrite(local, metadata, stores, source);
      if (deferred) return deferred;
      await markPending(stores.local, local, metadata, stores.now);
      const updated = await stores.remote.update(local, remote.updatedAt);
      if (updated) {
        await markConfirmed(stores.local, local, updated, stores.now);
        return {
          note: local,
          item: { noteId: local.id, status: "synced", source },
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
        await markConfirmed(stores.local, local, current, stores.now);
        return {
          note: local,
          item: { noteId: local.id, status: "synced", source },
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

function buildResult(
  results: SyncOneResult[],
  remoteReadError?: string,
): NotesSyncResult {
  const items = results.map((result) => result.item);
  return {
    notes: results
      .flatMap((result) => (result.note ? [result.note] : []))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    items,
    conflicts: results.flatMap((result) =>
      result.conflict ? [result.conflict] : [],
    ),
    summary: {
      total: items.length,
      pending: items.filter((item) => item.status === "pending").length,
      synced: items.filter((item) => item.status === "synced").length,
      conflicts: items.filter((item) => item.status === "conflict").length,
      errors: items.filter((item) => item.status === "error").length,
    },
    remoteReadError,
  };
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
      .map<SyncOneResult>((note) => {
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
            conflict: toConflict(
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
    return buildResult(results, errorMessage(error));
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
  // Sequential on purpose: the server rate-limits note writes per user, so a burst of parallel
  // inserts would fail together; after the first rate limit the remaining writes are deferred.
  const results: SyncOneResult[] = [];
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
  return buildResult(results);
}

/** The server copy changed after this device last saw it; a new sync presents the conflict. */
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
    await markConfirmed(localStore, local, inserted, now);
    return local;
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
  const updated = await stores.remote.update(local, currentRemote.updatedAt);
  if (!updated) throw new StaleNoteConflictError(noteId);
  await markConfirmed(localStore, local, updated, now);
  return local;
}

export type NoteWriteResult =
  /** The server confirmed exactly this version. */
  | { status: "synced" }
  /** Kept on this device and marked pending; the next sync sends it. */
  | { status: "pending"; error: string }
  /** The server copy changed meanwhile; a new sync presents both versions. */
  | { status: "conflict" };

/**
 * Saves a note the user just created or edited: first on this device (pending), then on the
 * server. A new note is inserted; a note the server confirmed before is updated only if the server
 * still holds that confirmed version (compare-and-set), so a change made on another device becomes
 * a conflict instead of being overwritten. Network failures keep the note pending locally. A
 * permanent refusal (`NotesWriteError` "rejected") restores the previous local state and is thrown.
 */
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
    await localStore.saveNote(note);
    await markPending(localStore, note, metadata, now);
    staged = true;
  } catch {
    // Without a local copy the write still goes to the server; failures then reach the caller.
  }

  const confirm = async (remote: LocalNote): Promise<NoteWriteResult> => {
    assertScope(remote, context);
    if (!notesMatch(note, remote))
      throw new Error("O servidor não confirmou integralmente a anotação.");
    if (staged) await markConfirmed(localStore, note, remote, now);
    return { status: "synced" };
  };

  // Compare against the version the server last confirmed, not the one on screen: an edit made
  // offline is still unknown to the server.
  const expectedRemoteUpdatedAt = staged
    ? metadata?.baselineHash
      ? metadata.baselineUpdatedAt
      : undefined
    : previous?.updatedAt;

  try {
    if (expectedRemoteUpdatedAt) {
      const updated = await stores.remote.update(note, expectedRemoteUpdatedAt);
      return updated ? await confirm(updated) : { status: "conflict" };
    }
    try {
      return await confirm(await stores.remote.insert(note));
    } catch (insertError) {
      // Offline: checking whether the insert landed would fail too (after retries); the note
      // stays pending and the next sync reconciles a response that was lost.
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
        ? await confirm(found)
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

/** After the server confirmed a deletion the user made, removes the note from this device too. */
export async function forgetDeletedNote(
  context: NotesSyncContext,
  noteId: string,
  localStore: NotesLocalStore = indexedDbNotesStore,
) {
  await localStore.forget(context.userId, noteId);
}

/**
 * Sign-out cleanup: removes the user's local copies that the server already holds unchanged.
 * Unsynced notes (pending, failed, in conflict, or never confirmed) stay so nothing is lost, as do
 * copies whose remote deletion the user accepted. Returns how many unsynced notes remain.
 */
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toGameNoteRow(note: LocalNote): GameNoteRow {
  return {
    id: note.id,
    user_id: note.userId,
    game_id: note.gameId,
    body: note.body,
    image_data_url: note.imageDataUrl || null,
    created_at: note.createdAt,
    updated_at: note.updatedAt,
  };
}

interface SupabaseErrorLike {
  message?: string;
  code?: string;
}

// Messages raised by guard_personal_payload (supabase/migrations/20261124220000_personal_payload_limits.sql).
const RATE_LIMIT_PATTERN = /too many changes/i;
// Older deployments raised the English sentence; current ones raise stable keys
// (supabase/migrations/20261126040000_payload_limits.sql).
const IMAGE_REJECTED_PATTERN = /image of up to 4 MB|note_image_invalid/i;
const IMAGE_TOO_LARGE_PATTERN = /note_image_too_large/i;
const IMAGE_QUOTA_PATTERN = /note_image_quota_exceeded/i;
// CHECK (char_length(body) <= 10000) on game_notes.
const BODY_LIMIT_PATTERN = /game_notes_body_check/i;
const EMPTY_NOTE_PATTERN = /game_notes_check/i;
export const NOTE_BODY_MAX_LENGTH = 10_000;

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

/**
 * Sync results keep raw failure text (fetch, PostgREST, IndexedDB) for diagnosis; this turns it
 * into something a member can read. Refusals written for members pass through unchanged.
 */
export function memberNoteSyncMessage(message: string | undefined) {
  if (!message) return undefined;
  if (MEMBER_MESSAGES.has(message)) return message;
  return userErrorMessage(
    { message },
    "Não foi possível sincronizar agora. Tente novamente em instantes.",
  );
}

/** Maps deliberate server refusals of a note write to `NotesWriteError`; other errors are returned as-is. */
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
  // Data exceptions (22xxx) and integrity violations (23xxx) are deterministic for the same
  // payload; 23505 is excluded because a duplicate id is reconciled by re-reading the row.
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
const FULL_ROWS_CHUNK = 40;

type GameNoteSummaryRow = Omit<GameNoteRow, "image_data_url">;

/**
 * Local notes whose image can stand in for the server's: the copy is unchanged since the server
 * confirmed it, so the server row with the same `updated_at` (the notes' version token, set by
 * every write on web and mobile) carries the same image.
 */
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
    /**
     * Lists the notes without their image payloads (base64, up to ~5 MB each) and downloads full
     * rows only for notes this device has not confirmed at that exact version.
     */
    async list(context) {
      const rows: GameNoteSummaryRow[] = [];
      const pageSize = 500;
      for (let start = 0; ; start += pageSize) {
        const { data, error } = await supabase
          .from("game_notes")
          .select(NOTE_LIST_COLUMNS)
          .eq("user_id", context.userId)
          .eq("game_id", context.gameId)
          .order("created_at")
          .order("id")
          .range(start, start + pageSize - 1);
        throwIfSupabaseError(error);
        const page = (data || []) as GameNoteSummaryRow[];
        rows.push(...page);
        if (page.length < pageSize) break;
      }
      const confirmed = await confirmedLocalNotes(localStore, context);
      const notes = new Map<string, LocalNote>();
      const missing: string[] = [];
      for (const row of rows) {
        const local = confirmed.get(row.id);
        if (local) {
          const candidate = fromGameNoteRow({
            ...row,
            image_data_url: local.note.imageDataUrl || null,
          });
          if (noteFingerprint(candidate) === local.baselineHash) {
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
      // A note deleted between the two reads is simply absent, as if listed a moment later.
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
    async update(note, expectedRemoteUpdatedAt) {
      const changes = {
        body: note.body,
        image_data_url: note.imageDataUrl || null,
        created_at: note.createdAt,
        updated_at: note.updatedAt,
      };
      const { data, error } = await supabase
        .from("game_notes")
        .update(changes)
        .eq("id", note.id)
        .eq("user_id", note.userId)
        .eq("game_id", note.gameId)
        .eq("updated_at", expectedRemoteUpdatedAt)
        .select("*");
      throwIfSupabaseWriteError(error);
      const rows = (data || []) as GameNoteRow[];
      return rows[0] ? fromGameNoteRow(rows[0]) : null;
    },
  };
}

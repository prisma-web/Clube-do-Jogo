import { noteImageKeyFromDataUrl, sameNoteImage } from './note-image';
import type { LocalNote } from './types';

export type NoteConflictKind =
  | 'different-without-baseline'
  | 'both-changed'
  | 'remote-deleted';

export type NotesConflictResolution =
  | 'use-local'
  | 'use-remote'
  | 'restore-local'
  | 'accept-remote-deletion';

export interface NotesSyncConflict {
  noteId: string;
  kind: NoteConflictKind;
  local: LocalNote;
  remote?: LocalNote;
  resolutions: NotesConflictResolution[];
}

export interface NotesSyncItem {
  noteId: string;
  status: 'pending' | 'synced' | 'conflict' | 'error';
  source: 'local' | 'remote' | 'both';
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

export interface NoteSyncOutcome {
  note?: LocalNote;
  item: NotesSyncItem;
  conflict?: NotesSyncConflict;
}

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
    ...(note.imageKey ? [note.imageKey] : []),
  ]);
}

function hashNoteString(input: string) {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `v1:${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}:${input.length}`;
}

export function noteFingerprint(note: LocalNote) {
  return hashNoteString(canonicalNote(note));
}

function semanticImage(note: LocalNote) {
  if (note.imageKey) return note.imageKey;
  if (!note.imageDataUrl) return null;
  return noteImageKeyFromDataUrl(note.userId, note.imageDataUrl) ?? note.imageDataUrl;
}

export function noteSemanticFingerprint(note: LocalNote) {
  return hashNoteString(
    JSON.stringify([
      note.id,
      note.userId,
      note.gameId,
      note.body,
      semanticImage(note),
      normalizedTimestamp(note.createdAt),
      normalizedTimestamp(note.updatedAt),
    ]),
  );
}

export function alignNoteImage(note: LocalNote, reference: LocalNote): LocalNote {
  if (note.imageDataUrl === reference.imageDataUrl && note.imageKey === reference.imageKey) return note;
  if (!sameNoteImage(note, reference)) return note;
  const aligned: LocalNote = { ...note };
  delete aligned.imageDataUrl;
  delete aligned.imageKey;
  return {
    ...aligned,
    ...(reference.imageDataUrl ? { imageDataUrl: reference.imageDataUrl } : {}),
    ...(reference.imageKey ? { imageKey: reference.imageKey } : {}),
  };
}

export function notesMatch(left: LocalNote, right: LocalNote) {
  return noteFingerprint(left) === noteFingerprint(alignNoteImage(right, left));
}

export function noteConflictResolutions(
  kind: NoteConflictKind,
): NotesConflictResolution[] {
  return kind === 'remote-deleted'
    ? ['restore-local', 'accept-remote-deletion']
    : ['use-local', 'use-remote'];
}

export function toNoteConflict(
  local: LocalNote,
  kind: NoteConflictKind,
  remote?: LocalNote,
): NotesSyncConflict {
  return {
    noteId: local.id,
    kind,
    local,
    remote,
    resolutions: noteConflictResolutions(kind),
  };
}

export function buildNotesSyncResult(
  results: NoteSyncOutcome[],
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
      pending: items.filter((item) => item.status === 'pending').length,
      synced: items.filter((item) => item.status === 'synced').length,
      conflicts: items.filter((item) => item.status === 'conflict').length,
      errors: items.filter((item) => item.status === 'error').length,
    },
    remoteReadError,
  };
}

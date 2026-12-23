import { focusManager, onlineManager } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { keys } from '@clube-do-jogo/client';
import { createNotesClient, isNoteImageRejection, NotesConflictError, offloadNoteImage, type NotesClient } from '@clube-do-jogo/data';
import { useAppInternal } from '@/boot/app-provider';
import { getMobileApiTransport, getMobileDataPort, nativeStorage, nativeStorageKeys } from '@/platform';
import {
  clearConflict,
  createPendingNotesStore,
  dequeue,
  markAttempt,
  markConflict,
  markRejected,
  serializeQueue,
  type PendingNotesStore,
} from './notes-queue';
import { notesCacheKey } from './notes-offline-cache';
import { refetchNotesAfterWrite } from './notes-refresh';
import { addToNotesOfflineCache } from './use-notes-offline-cache';

export type NotesSession = ReturnType<typeof useAppInternal>;

let demoNotesClient: NotesClient | undefined;
const storageWrites = new Map<string, Promise<void>>();
const pendingNotesStores = new Map<string, PendingNotesStore>();

export function writeInOrder(key: string, operation: () => Promise<void>) {
  const previous = storageWrites.get(key) || Promise.resolve();
  const next = previous.catch(() => undefined).then(operation);
  storageWrites.set(key, next);
  const cleanup = () => {
    if (storageWrites.get(key) === next) storageWrites.delete(key);
  };
  void next.then(cleanup, cleanup);
  return next;
}

export function writesSettled(key: string): Promise<void> {
  return (storageWrites.get(key) || Promise.resolve()).catch(() => undefined);
}

export function getNotesClient(isDemo: boolean, clubId: string | null): NotesClient {
  if (!isDemo) return createNotesClient({ port: getMobileDataPort(clubId), clubId });
  demoNotesClient ||= createNotesClient({ demo: true });
  return demoNotesClient;
}

export function requireUser(userId: string | null) {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}

export function notesKey(session: NotesSession, gameId: string, snapshotMonth: string | null) {
  return ['notes', session.sessionEpoch, session.userId, session.isDemo, gameId, snapshotMonth, snapshotMonth ? (session.clubId ?? 'none') : null] as const;
}

export function countChanged(session: NotesSession, gameId: string) {
  void session.queryClient.invalidateQueries({ queryKey: keys.noteTimes(session, gameId), exact: true });
}

function pendingNotesPrefix(userId: string) {
  return `@clube-do-jogo/notes-pending-queue/${encodeURIComponent(userId)}/`;
}

export function pendingNotesKey(userId: string, gameId: string) {
  return `${pendingNotesPrefix(userId)}${encodeURIComponent(gameId)}`;
}

export function sharedPendingNotesStore(key: string): PendingNotesStore {
  let store = pendingNotesStores.get(key);
  if (!store) {
    store = createPendingNotesStore({
      read: () => nativeStorage.getItem(key),
      write: queue => {
        void writeInOrder(key, () => queue.size
          ? nativeStorage.setItem(key, serializeQueue(queue))
          : nativeStorage.removeItem(key));
      },
    });
    pendingNotesStores.set(key, store);
  }
  return store;
}

export async function sendPendingNote(session: NotesSession, store: PendingNotesStore, gameId: string, noteId: string): Promise<void> {
  const epoch = session.sessionEpoch;
  const client = getNotesClient(session.isDemo, session.clubId);
  for (let again = true; again;) {
    if (!session.isSessionCurrent(epoch) || store.getSnapshot().conflicts.has(noteId)) return;
    const entry = store.getSnapshot().queue.get(noteId);
    if (!entry || entry.rejectedReason || !store.flushGate.begin(noteId)) return;
    try {
      const userId = requireUser(session.userId);
      const note = await offloadNoteImage(entry.note, session.isDemo ? null : getMobileApiTransport());
      const saved = entry.origin === 'update'
        ? await client.update({ userId, isDemo: session.isDemo, note, expectedUpdatedAt: entry.expectedUpdatedAt || entry.note.updatedAt })
        : await client.create({ userId, isDemo: session.isDemo, note });
      if (!session.isSessionCurrent(epoch)) return;
      void addToNotesOfflineCache(notesCacheKey(userId, session.isDemo, epoch, gameId, null), saved);
      store.setQueue(dequeue(store.getSnapshot().queue, noteId));
      store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
      void refetchNotesAfterWrite(session.queryClient, notesKey(session, gameId, null), saved);
      countChanged(session, gameId);
    } catch (error) {
      if (!session.isSessionCurrent(epoch)) return;
      if (error instanceof NotesConflictError) {
        store.setConflicts(markConflict(store.getSnapshot().conflicts, noteId, error.kind === 'changed' && error.remote
          ? { kind: 'changed', local: entry.note, remote: error.remote }
          : { kind: 'deleted', local: entry.note }));
      }
      const message = error instanceof Error ? error.message : 'Não foi possível enviar a anotação.';
      store.setQueue(isNoteImageRejection(error)
        ? markRejected(store.getSnapshot().queue, noteId, message)
        : markAttempt(store.getSnapshot().queue, noteId, message));
    } finally {
      again = store.flushGate.finish(noteId);
    }
  }
}

export function sendPendingNotes(session: NotesSession, store: PendingNotesStore, gameId: string) {
  for (const noteId of store.getSnapshot().queue.keys()) void sendPendingNote(session, store, gameId, noteId);
}

async function sendEveryPendingNote(session: NotesSession, userId: string) {
  const prefix = pendingNotesPrefix(userId);
  const stored = await nativeStorageKeys().catch(() => []);
  for (const key of stored.filter(name => name.startsWith(prefix))) {
    const store = sharedPendingNotesStore(key);
    const gameId = decodeURIComponent(key.slice(prefix.length));
    void store.load().then(() => sendPendingNotes(session, store, gameId), () => undefined);
  }
}

export function NotesOutbox() {
  const session = useAppInternal();
  const { ready, userId, isDemo, sessionEpoch } = session;
  const send = useEffectEvent(() => {
    if (userId) void sendEveryPendingNote(session, userId);
  });
  const active = ready && !!userId && !isDemo;
  useEffect(() => {
    if (!active) return undefined;
    send();
    const stopOnline = onlineManager.subscribe(online => { if (online) send(); });
    const stopFocus = focusManager.subscribe(focused => { if (focused) send(); });
    return () => {
      stopOnline();
      stopFocus();
    };
  }, [active, userId, sessionEpoch]);
  return null;
}

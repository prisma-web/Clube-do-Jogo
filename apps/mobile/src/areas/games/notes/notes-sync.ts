import {
  focusManager,
  onlineManager,
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import * as React from 'react';
import { randomUUID } from 'expo-crypto';
import { isNoteImageKey, type LocalNote, type NoteImageFields } from '@clube-do-jogo/domain';
import { keys, useNoteImageUrls } from '@clube-do-jogo/client';
import {
  createNotesClient,
  isNoteImageRejection,
  NotesConflictError,
  offloadNoteImage,
  type NoteDeleteInput,
  type NotesClient,
} from '@clube-do-jogo/data';
import { useAppInternal } from '@/boot/app-provider';
import { getMobileClubSupabaseClient, nativeStorage } from '@/platform';
import { getMobileApiTransport } from '@/platform/api-transport';
import {
  clearConflict,
  createPendingNotesStore,
  dequeue as dequeueNote,
  enqueue as enqueueNote,
  markAttempt,
  markConflict,
  markRejected,
  withoutImage,
  serializeQueue,
  type NoteConflictsByNoteId,
  type PendingLocalNote,
  type PendingNotesQueue,
  type PendingNotesStore,
} from '@/state/notes-queue';
import { refetchNotesAfterWrite } from '@/state/notes-refresh';

export { randomUUID as createNativeNoteId } from 'expo-crypto';
export { mergePendingIntoList, type NoteConflict, type PendingLocalNote, type PendingNotesQueue } from '@/state/notes-queue';

export type NoteDeleteVariables = {
  gameId: string;
  noteId: string;
  expectedUpdatedAt?: string;
  historical?: boolean;
};

export type NoteDraftTarget =
  | { kind: 'new'; id: string; createdAt: string }
  | { kind: 'edit'; id: string; createdAt: string; expectedUpdatedAt: string };

export interface NoteDraft {
  target?: NoteDraftTarget;
  body: string;
  imageDataUrl?: string;
  imageKey?: string;
  updatedAt: string;
}

export interface NoteDraftState {
  draft: NoteDraft;
  loading: boolean;
  error: Error | null;
  setDraft(value: NoteDraft | ((current: NoteDraft) => NoteDraft)): void;
  clearDraft(): void;
}

type DiscussionContext = ReturnType<typeof useAppInternal>;
type NoteMutationContext = {
  key: readonly unknown[];
  previous: LocalNote[] | undefined;
};

let demoNotesClient: NotesClient | undefined;
const liveNotesClients = new Map<string, NotesClient>();

const draftWrites = new Map<string, Promise<void>>();

function enqueueDraftWrite(key: string, operation: () => Promise<void>) {
  const previous = draftWrites.get(key) || Promise.resolve();
  const next = previous.catch(() => undefined).then(operation);
  draftWrites.set(key, next);
  const cleanup = () => {
    if (draftWrites.get(key) === next) draftWrites.delete(key);
  };
  void next.then(cleanup, cleanup);
  return next;
}


function getNotesClient(isDemo: boolean, clubId: string | null): NotesClient {
  if (isDemo) {
    demoNotesClient ||= createNotesClient({ demo: true });
    return demoNotesClient;
  }
  const key = clubId || '';
  let client = liveNotesClients.get(key);
  if (!client) {
    client = createNotesClient({ supabase: getMobileClubSupabaseClient(clubId), clubId });
    liveNotesClients.set(key, client);
  }
  return client;
}

function requireUser(userId: string | null) {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}


function notesKey(context: DiscussionContext, gameId: string, snapshotMonth: string | null) {
  return ['notes', context.sessionEpoch, context.userId, context.isDemo, gameId, snapshotMonth, snapshotMonth ? (context.clubId ?? 'none') : null] as const;
}

function countChanged(context: DiscussionContext, gameId: string) {
  void context.queryClient.invalidateQueries({ queryKey: keys.noteTimes(context, gameId), exact: true });
}


export function notesQueryKey(context: DiscussionContext, gameId: string, snapshotMonth: string | null = null) {
  return notesKey(context, gameId, snapshotMonth);
}


function noteDeleteInput(context: DiscussionContext, input: NoteDeleteVariables): NoteDeleteInput {
  return { userId: requireUser(context.userId), isDemo: context.isDemo, gameId: input.gameId, noteId: input.noteId, expectedUpdatedAt: input.expectedUpdatedAt, historical: input.historical === true };
}


function snapshotFor(options?: { snapshotMonth?: string | null }) {
  return options?.snapshotMonth || null;
}

export function useNotes(gameId: string, options?: { snapshotMonth?: string | null }): UseQueryResult<LocalNote[], Error> {
  const context = useAppInternal();
  const snapshotMonth = snapshotFor(options);
  const key = React.useMemo(() => notesKey(context, gameId, snapshotMonth), [context, gameId, snapshotMonth]);
  const client = getNotesClient(context.isDemo, context.clubId);
  return useQuery<LocalNote[], Error>({
    queryKey: key,
    enabled: context.ready && Boolean(context.userId) && Boolean(gameId),
    queryFn: () => client.read({
      userId: requireUser(context.userId),
      isDemo: context.isDemo,
      gameId,
      snapshotMonth,
    }),
  });
}

export function useDeleteNote(): UseMutationResult<void, Error, NoteDeleteVariables, NoteMutationContext> {
  const context = useAppInternal();
  const epoch = context.sessionEpoch;
  const client = getNotesClient(context.isDemo, context.clubId);
  return useMutation<void, Error, NoteDeleteVariables, NoteMutationContext>({
    mutationFn: input => {
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      return client.remove(noteDeleteInput(context, input));
    },
    onMutate: async input => {
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      if (input.historical === true) throw new Error('O histórico é somente leitura.');
      const key = notesKey(context, input.gameId, null);
      await context.queryClient.cancelQueries({ queryKey: key });
      if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
      const previous = context.queryClient.getQueryData<LocalNote[]>(key);
      return { key, previous };
    },
    onError: (_error, _input, mutationContext) => {
      if (context.isSessionCurrent(epoch) && mutationContext) context.queryClient.setQueryData(mutationContext.key, mutationContext.previous);
    },
    onSettled: (_data, _error, input, mutationContext) => {
      if (!context.isSessionCurrent(epoch) || !mutationContext) return;
      void context.queryClient.invalidateQueries({ queryKey: mutationContext.key });
      countChanged(context, input.gameId);
    },
  });
}

const EMPTY_DRAFT: NoteDraft = { body: '', updatedAt: '' };

function draftKey(userId: string, gameId: string) {
  return `@clube-do-jogo/note-draft/${encodeURIComponent(userId)}/${encodeURIComponent(gameId)}`;
}

function parseDraft(value: string | null): NoteDraft {
  if (!value) return { ...EMPTY_DRAFT };
  try {
    const parsed = JSON.parse(value) as Partial<NoteDraft>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.body !== 'string' || (parsed.imageDataUrl !== undefined && typeof parsed.imageDataUrl !== 'string')
      || (parsed.imageKey !== undefined && !isNoteImageKey(parsed.imageKey))) return { ...EMPTY_DRAFT };
    return {
      target: parsed.target && typeof parsed.target.id === 'string' && typeof parsed.target.createdAt === 'string'
        && (parsed.target.kind === 'new' || (parsed.target.kind === 'edit' && typeof parsed.target.expectedUpdatedAt === 'string')) ? parsed.target : undefined,
      body: parsed.body,
      imageDataUrl: parsed.imageDataUrl,
      ...(parsed.imageKey ? { imageKey: parsed.imageKey } : {}),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { ...EMPTY_DRAFT };
  }
}

export function useNoteDraft(gameId: string): NoteDraftState {
  const context = useAppInternal();
  const userId = context.userId;
  const epoch = context.sessionEpoch;
  const key = userId && gameId ? draftKey(userId, gameId) : null;
  const [draft, setDraftState] = React.useState<NoteDraft>({ ...EMPTY_DRAFT });
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const [errorKey, setErrorKey] = React.useState<string | null>(null);
  const loadGeneration = React.useRef(0);
  const latestDraft = React.useRef<{ key: string; epoch: number; value: NoteDraft } | null>(null);

  React.useEffect(() => {
    const generation = ++loadGeneration.current;
    if (!key || !context.ready) {
      return undefined;
    }
    void (draftWrites.get(key) || Promise.resolve()).catch(() => undefined).then(() => nativeStorage.getItem(key)).then(value => {
      if (generation !== loadGeneration.current || !context.isSessionCurrent(epoch) || context.userId !== userId) return;
      const parsed = parseDraft(value);
      latestDraft.current = { key, epoch, value: parsed };
      setDraftState(parsed);
      setLoadedKey(key);
      setErrorKey(null);
    }).catch(reason => {
      if (generation !== loadGeneration.current || !context.isSessionCurrent(epoch) || context.userId !== userId) return;
      setLoadedKey(key);
      setErrorKey(key);
      setError(reason instanceof Error ? reason : new Error('Não foi possível carregar o rascunho.'));
    });
    return () => { loadGeneration.current += 1; };
  }, [context, context.ready, epoch, key, userId]);

  const visibleDraft = loadedKey === key ? draft : EMPTY_DRAFT;
  const visibleError = errorKey === key ? error : null;
  const setDraft = React.useCallback((value: NoteDraft | ((current: NoteDraft) => NoteDraft)) => {
    if (!key || !context.isSessionCurrent(epoch)) return;
    loadGeneration.current += 1;
    const current = latestDraft.current;
    const previous = current?.key === key && current.epoch === epoch ? current.value : EMPTY_DRAFT;
    const next = typeof value === 'function' ? value(previous) : value;
    latestDraft.current = { key, epoch, value: next };
    setDraftState(next);
    setLoadedKey(key);
    setErrorKey(key);
    setError(null);
    const operation = enqueueDraftWrite(key, () => next.body || next.imageDataUrl || next.imageKey
      ? nativeStorage.setItem(key, JSON.stringify(next))
      : nativeStorage.removeItem(key));
    void operation.catch(reason => {
      if (context.isSessionCurrent(epoch) && context.userId === userId) setError(reason instanceof Error ? reason : new Error('Não foi possível salvar o rascunho.'));
    });
  }, [context, epoch, key, userId]);

  const clearDraft = React.useCallback(() => {
    if (!key || !context.isSessionCurrent(epoch)) return;
    loadGeneration.current += 1;
    latestDraft.current = { key, epoch, value: { ...EMPTY_DRAFT } };
    setDraftState({ ...EMPTY_DRAFT });
    setLoadedKey(key);
    setErrorKey(key);
    setError(null);
    void enqueueDraftWrite(key, () => nativeStorage.removeItem(key)).catch(reason => {
      if (context.isSessionCurrent(epoch) && context.userId === userId) setError(reason instanceof Error ? reason : new Error('Não foi possível apagar o rascunho.'));
    });
  }, [context, epoch, key, userId]);

  return { draft: visibleDraft, loading: Boolean(key) && loadedKey !== key, error: visibleError, setDraft, clearDraft };
}

function pendingNotesKey(userId: string, gameId: string) {
  return `@clube-do-jogo/notes-pending-queue/${encodeURIComponent(userId)}/${encodeURIComponent(gameId)}`;
}

const pendingNotesStores = new Map<string, PendingNotesStore>();

function sharedPendingNotesStore(key: string): PendingNotesStore {
  let store = pendingNotesStores.get(key);
  if (!store) {
    store = createPendingNotesStore({
      read: () => nativeStorage.getItem(key),
      write: queue => {
        void enqueueDraftWrite(key, () => queue.size
          ? nativeStorage.setItem(key, serializeQueue(queue))
          : nativeStorage.removeItem(key));
      },
    });
    pendingNotesStores.set(key, store);
  }
  return store;
}

function unsavedPendingNotesStore(): PendingNotesStore {
  return createPendingNotesStore({ read: async () => null, write: () => undefined });
}

export interface NotesPendingQueueState {
  queue: PendingNotesQueue;
  conflicts: NoteConflictsByNoteId;
  loading: boolean;
  corruptionError: Error | null;
  submitCreate(note: LocalNote): void;
  submitUpdate(note: LocalNote, expectedUpdatedAt: string): void;
  resolveUseRemote(noteId: string): void;
  resolveKeepAsNew(noteId: string): void;
  retryWithoutImage(noteId: string): void;
  discardPending(noteId: string): void;
  resolveUseLocal(noteId: string): void;
  resolveAcceptDeletion(noteId: string): void;
  retryAll(): void;
}

export function useNotesPendingQueue(gameId: string): NotesPendingQueueState {
  const context = useAppInternal();
  const userId = context.userId;
  const epoch = context.sessionEpoch;
  const client = getNotesClient(context.isDemo, context.clubId);
  const key = userId && gameId ? pendingNotesKey(userId, gameId) : null;

  const store = React.useMemo(() => key ? sharedPendingNotesStore(key) : unsavedPendingNotesStore(), [key]);
  const subscribe = React.useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const getSnapshot = React.useCallback(() => store.getSnapshot(), [store]);
  const { queue, conflicts } = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [corruptionError, setCorruptionError] = React.useState<Error | null>(null);

  React.useEffect(() => {
    if (!key || !context.ready) return undefined;
    let cancelled = false;
    void store.load().then(unrecoverableCount => {
      if (cancelled || !context.isSessionCurrent(epoch) || context.userId !== userId) return;
      setCorruptionError(unrecoverableCount > 0
        ? new Error(`${unrecoverableCount} anotação${unrecoverableCount === 1 ? '' : 'ões'} pendente${unrecoverableCount === 1 ? '' : 's'} não p${unrecoverableCount === 1 ? 'ôde' : 'uderam'} ser recuperada${unrecoverableCount === 1 ? '' : 's'}.`)
        : null);
      setLoadedKey(key);
    }, reason => {
      if (cancelled || !context.isSessionCurrent(epoch) || context.userId !== userId) return;
      setCorruptionError(reason instanceof Error ? reason : new Error('Não foi possível carregar as anotações pendentes.'));
      setLoadedKey(key);
    });
    return () => { cancelled = true; };
  }, [context, context.ready, epoch, key, store, userId]);

  const flushOne = React.useCallback(async (noteId: string): Promise<void> => {
    for (let again = true; again;) {
      if (!context.isSessionCurrent(epoch) || store.getSnapshot().conflicts.has(noteId)) return;
      const entry = store.getSnapshot().queue.get(noteId);
      if (!entry || entry.rejectedReason || !store.flushGate.begin(noteId)) return;
      try {
        const resolvedUserId = requireUser(context.userId);
        const note = await offloadNoteImage(entry.note, context.isDemo ? null : getMobileApiTransport());
        if (entry.origin === 'update') {
          await client.update({ userId: resolvedUserId, isDemo: context.isDemo, note, expectedUpdatedAt: entry.expectedUpdatedAt || entry.note.updatedAt });
        } else {
          await client.create({ userId: resolvedUserId, isDemo: context.isDemo, note });
        }
        if (!context.isSessionCurrent(epoch)) return;
        store.setQueue(dequeueNote(store.getSnapshot().queue, noteId));
        store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
        void refetchNotesAfterWrite(context.queryClient, notesKey(context, gameId, null));
        countChanged(context, gameId);
      } catch (error) {
        if (!context.isSessionCurrent(epoch)) return;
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
  }, [client, context, epoch, gameId, store]);

  const flushAll = React.useCallback(() => {
    for (const noteId of store.getSnapshot().queue.keys()) void flushOne(noteId);
  }, [flushOne, store]);

  React.useEffect(() => {
    if (!key || loadedKey !== key || !context.userId) return undefined;
    flushAll();
    const unsubscribeOnline = onlineManager.subscribe(() => { if (onlineManager.isOnline()) flushAll(); });
    const unsubscribeFocus = focusManager.subscribe(() => { if (focusManager.isFocused()) flushAll(); });
    return () => {
      unsubscribeOnline();
      unsubscribeFocus();
    };
  }, [context.userId, flushAll, key, loadedKey]);

  const submitCreate = React.useCallback((note: LocalNote) => {
    const entry: PendingLocalNote = { note, origin: 'create', generation: 0 };
    store.setQueue(enqueueNote(store.getSnapshot().queue, entry));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, note.id));
    void flushOne(note.id);
  }, [flushOne, store]);

  const submitUpdate = React.useCallback((note: LocalNote, expectedUpdatedAt: string) => {
    const entry: PendingLocalNote = { note, origin: 'update', expectedUpdatedAt, generation: 0 };
    store.setQueue(enqueueNote(store.getSnapshot().queue, entry));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, note.id));
    void flushOne(note.id);
  }, [flushOne, store]);

  const resolveUseRemote = React.useCallback((noteId: string) => {
    store.setQueue(dequeueNote(store.getSnapshot().queue, noteId));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
    void context.queryClient.invalidateQueries({ queryKey: notesKey(context, gameId, null) });
  }, [context, gameId, store]);

  const resolveKeepAsNew = React.useCallback((noteId: string) => {
    const entry = store.getSnapshot().queue.get(noteId);
    if (!entry) return;
    const createdAt = new Date().toISOString();
    const fresh: PendingLocalNote = { note: { ...entry.note, id: randomUUID(), createdAt, updatedAt: createdAt }, origin: 'create', generation: 0 };
    store.setQueue(enqueueNote(dequeueNote(store.getSnapshot().queue, noteId), fresh));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
    void flushOne(fresh.note.id);
  }, [flushOne, store]);

  const retryWithoutImage = React.useCallback((noteId: string) => {
    const entry = store.getSnapshot().queue.get(noteId);
    const next = entry ? withoutImage(entry) : null;
    if (!next) return;
    store.setQueue(enqueueNote(store.getSnapshot().queue, next));
    void flushOne(noteId);
  }, [flushOne, store]);

  const discardPending = React.useCallback((noteId: string) => {
    store.setQueue(dequeueNote(store.getSnapshot().queue, noteId));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
  }, [store]);

  const resolveUseLocal = React.useCallback((noteId: string) => {
    const entry = store.getSnapshot().queue.get(noteId);
    const conflict = store.getSnapshot().conflicts.get(noteId);
    if (!entry || !conflict) return;
    const next: PendingLocalNote = conflict.kind === 'changed'
      ? { note: { ...entry.note, updatedAt: new Date().toISOString() }, origin: 'update', expectedUpdatedAt: conflict.remote.updatedAt, generation: 0 }
      : { note: entry.note, origin: 'create', generation: 0 };
    store.setQueue(enqueueNote(store.getSnapshot().queue, next));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
    void flushOne(noteId);
  }, [flushOne, store]);

  const resolveAcceptDeletion = React.useCallback((noteId: string) => {
    if (store.getSnapshot().conflicts.get(noteId)?.kind !== 'deleted') return;
    store.setQueue(dequeueNote(store.getSnapshot().queue, noteId));
    store.setConflicts(clearConflict(store.getSnapshot().conflicts, noteId));
    void context.queryClient.invalidateQueries({ queryKey: notesKey(context, gameId, null) });
  }, [context, gameId, store]);

  const retryAll = React.useCallback(() => {
    if (!key || loadedKey !== key) return;
    flushAll();
  }, [flushAll, key, loadedKey]);

  return {
    queue,
    conflicts,
    loading: Boolean(key) && loadedKey !== key,
    corruptionError,
    submitCreate,
    submitUpdate,
    resolveUseRemote,
    resolveKeepAsNew,
    retryWithoutImage,
    discardPending,
    resolveUseLocal,
    resolveAcceptDeletion,
    retryAll,
  };
}

export function useMobileNoteImageUrls(notes: readonly NoteImageFields[]) {
  const { isDemo } = useAppInternal();
  return useNoteImageUrls(isDemo ? null : getMobileApiTransport(), notes);
}

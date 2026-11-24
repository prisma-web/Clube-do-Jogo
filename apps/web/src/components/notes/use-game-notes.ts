"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { useToast } from "@/components/ui/toast";
import { deleteNote, getNoteSyncMetadata, loadNotes, saveNote } from "@/lib/local-notes";
import {
  createSupabaseNotesRemote,
  forgetDeletedNote,
  memberNoteSyncMessage,
  NotesWriteError,
  resolveNoteConflict,
  StaleNoteConflictError,
  syncNotes,
  writeNote,
  type NotesConflictResolution,
  type NotesSyncConflict,
  type NotesSyncResult,
  type NoteWriteResult,
} from "@/lib/notes-sync";
import { createClient } from "@/lib/supabase/client";
import type { LocalNote } from "@/lib/types";
import { toUserError, UserFacingError, userErrorMessage } from "@/lib/user-errors";

function sortByCreation(notes: LocalNote[]) {
  return [...notes].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function upsertNote(notes: LocalNote[], note: LocalNote) {
  return sortByCreation([...notes.filter((item) => item.id !== note.id), note]);
}

function without<T>(record: Record<string, T>, id: string) {
  if (!(id in record)) return record;
  const next = { ...record };
  delete next[id];
  return next;
}

/** Last notes shown per account and game: coming back to the page renders them at once, then syncs. */
const shownNotes = new Map<string, LocalNote[]>();

/**
 * The person's notes of one game (personal, `game_notes`; never scoped to a club), local first: the
 * copy kept in memory or on this device shows at once, then the server sync replaces it. Writes are
 * optimistic and survive being offline (kept on the device, sent when the connection comes back).
 * Mount it under a `key` with the account and the game, so switching either starts fresh.
 */
export function useGameNotes(gameId: string) {
  const { user, isDemo } = useApp();
  const userId = user!.id;
  const memoryKey = `${userId}:${gameId}`;
  // game_notes is personal: the account client, whatever club is open.
  const supabase = useMemo(() => createClient(), []);
  const remote = useMemo(() => createSupabaseNotesRemote(supabase), [supabase]);
  const toast = useToast();
  const optimistic = useQuietOptimistic();

  const [notes, setNotesState] = useState<LocalNote[] | null>(() => shownNotes.get(memoryKey) ?? null);
  const setNotes = useCallback(
    (next: LocalNote[] | ((current: LocalNote[]) => LocalNote[])) =>
      setNotesState((current) => {
        const value = typeof next === "function" ? next(current || []) : next;
        shownNotes.set(memoryKey, value);
        return value;
      }),
    [memoryKey],
  );
  const [syncResult, setSyncResult] = useState<NotesSyncResult>();
  const [localCacheError, setLocalCacheError] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [conflictErrors, setConflictErrors] = useState<Record<string, string>>({});
  // Notes saved on this device whose upload failed (offline, rate limit) since the last sync,
  // with the raw failure reason.
  const [unsent, setUnsent] = useState<Record<string, string>>({});
  const generationRef = useRef(0);
  // Writes in flight: a sync that started before them must not hide or resurrect these notes.
  const savingRef = useRef(new Map<string, LocalNote>());
  const deletingRef = useRef(new Set<string>());
  const shownRef = useRef(notes !== null);
  useEffect(() => {
    shownRef.current = notes !== null;
  }, [notes]);

  const withWritesInFlight = useCallback((items: LocalNote[]) => {
    let merged = items.filter((note) => !deletingRef.current.has(note.id));
    for (const note of savingRef.current.values()) merged = upsertNote(merged, note);
    return merged;
  }, []);

  useEffect(() => {
    let alive = true;
    let settled = false;
    generationRef.current += 1;
    const context = { userId, gameId };
    void Promise.resolve().then(async () => {
      if (!alive) return;
      setLoadError("");
      if (isDemo) {
        const items = await loadNotes(userId, gameId).catch(() => []);
        if (alive) setNotes(withWritesInFlight(items));
        return;
      }
      // This device's copy shows while the server is asked (only when there is something to show:
      // an empty local copy says nothing about the server).
      if (!shownRef.current)
        void loadNotes(userId, gameId)
          .then((items) => {
            if (alive && !settled && !shownRef.current && items.length) setNotes(withWritesInFlight(items));
          })
          .catch(() => undefined);
      try {
        let items: LocalNote[];
        try {
          const result = await syncNotes(context, { remote });
          if (alive) {
            setSyncResult(result);
            setLocalCacheError(false);
          }
          items = result.notes;
        } catch {
          // This device's storage is unavailable (private mode, quota): show the server copy.
          if (alive) setLocalCacheError(true);
          items = await remote.list(context);
        }
        settled = true;
        if (alive) setNotes(withWritesInFlight(items));
      } catch (error) {
        settled = true;
        if (!alive) return;
        // Notes already on screen stay; the sync bar says the server could not be reached.
        if (shownRef.current) setLocalCacheError(true);
        else setLoadError(userErrorMessage(error, "Não foi possível carregar as anotações."));
      }
    });
    return () => {
      alive = false;
      generationRef.current += 1;
    };
  }, [gameId, isDemo, reloadToken, remote, setNotes, userId, withWritesInFlight]);

  const resync = useCallback(
    async (retryRejected = false) => {
      if (isDemo) return;
      const token = generationRef.current;
      setSyncing(true);
      try {
        const result = await syncNotes({ userId, gameId }, { remote }, { retryRejected });
        if (token !== generationRef.current) return;
        setSyncResult(result);
        setNotes(withWritesInFlight(result.notes));
        setUnsent({});
        setLocalCacheError(false);
      } catch {
        if (token !== generationRef.current) return;
        setLocalCacheError(true);
      } finally {
        if (token === generationRef.current) setSyncing(false);
      }
    },
    [gameId, isDemo, remote, setNotes, userId, withWritesInFlight],
  );

  const hasUnsynced =
    Object.keys(unsent).length > 0 || Boolean(syncResult?.summary.pending || syncResult?.summary.errors);
  const resyncRef = useRef(resync);
  const hasUnsyncedRef = useRef(hasUnsynced);
  useEffect(() => {
    resyncRef.current = resync;
    hasUnsyncedRef.current = hasUnsynced;
  }, [hasUnsynced, resync]);

  // Notes kept on this device go out as soon as the connection or the tab comes back.
  useEffect(() => {
    if (isDemo) return;
    const retry = () => {
      if (hasUnsyncedRef.current && document.visibilityState === "visible") void resyncRef.current();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [isDemo]);

  /** Saves a new note or an edit; false when the server refused it (already rolled back and announced). */
  async function save(note: LocalNote, existing?: LocalNote): Promise<boolean> {
    savingRef.current.set(note.id, note);
    let outcome = { status: "synced" } as NoteWriteResult;
    const saved = await optimistic(
      () => setNotes((current) => upsertNote(current, note)),
      () =>
        setNotes((current) =>
          existing ? upsertNote(current, existing) : current.filter((item) => item.id !== note.id),
        ),
      async () => {
        try {
          if (isDemo) return await saveNote(note);
          outcome = await writeNote({ userId, gameId }, note, existing, { remote });
        } catch (error) {
          throw error instanceof NotesWriteError
            ? new UserFacingError(error.message)
            : toUserError(error, "Não foi possível salvar a anotação.");
        } finally {
          savingRef.current.delete(note.id);
        }
      },
    );
    if (!saved) return false;
    if (outcome.status === "pending") {
      const reason = outcome.error;
      setUnsent((current) => ({ ...current, [note.id]: reason }));
      toast.show({ message: "Anotação guardada neste aparelho. Ela será enviada quando possível." });
    } else if (outcome.status === "conflict") {
      toast.show({ message: "Esta anotação foi alterada em outro dispositivo. Revise as versões." });
      await resync();
    } else setUnsent((current) => without(current, note.id));
    return true;
  }

  async function remove(id: string) {
    const deleting = notes?.find((item) => item.id === id);
    if (!deleting) return;
    const context = { userId, gameId };
    deletingRef.current.add(id);
    let changedElsewhere = false;
    await optimistic(
      () => setNotes((current) => current.filter((item) => item.id !== id)),
      () => setNotes((current) => upsertNote(current, deleting)),
      async () => {
        try {
          if (isDemo) return await deleteNote(id);
          // The server holds the last confirmed version, which differs from the one on screen
          // when an edit is still waiting to be sent.
          const metadata = await getNoteSyncMetadata(userId, id).catch(() => undefined);
          const expectedUpdatedAt = metadata?.baselineUpdatedAt || deleting.updatedAt;
          const { data, error } = await supabase
            .from("game_notes")
            .delete()
            .eq("id", id)
            .eq("user_id", userId)
            .eq("game_id", gameId)
            .eq("updated_at", expectedUpdatedAt)
            .select("id");
          if (error) throw error;
          if (!data?.length) {
            const stillRemote = await remote.get(context, id);
            if (stillRemote) throw new StaleNoteConflictError(id);
          }
          try {
            await forgetDeletedNote(context, id);
          } catch {
            setLocalCacheError(true);
          }
        } catch (error) {
          if (error instanceof StaleNoteConflictError) {
            changedElsewhere = true;
            throw new UserFacingError(
              "Esta anotação foi alterada em outro dispositivo. Confira a versão atual antes de excluir.",
            );
          }
          throw toUserError(error, "Não foi possível excluir a anotação.");
        } finally {
          deletingRef.current.delete(id);
        }
      },
    );
    setUnsent((current) => without(current, id));
    if (changedElsewhere) await resync();
  }

  function manualResync() {
    setRetryCount((count) => count + 1);
    void resync(true);
  }

  async function resolveConflict(conflict: NotesSyncConflict, resolution: NotesConflictResolution) {
    const token = generationRef.current;
    setResolvingId(conflict.noteId);
    setConflictErrors((current) => ({ ...current, [conflict.noteId]: "" }));
    try {
      await resolveNoteConflict({ userId, gameId }, conflict.noteId, resolution, { remote });
      if (token !== generationRef.current) return;
      await resync();
    } catch (error) {
      if (token !== generationRef.current) return;
      const message =
        error instanceof StaleNoteConflictError || error instanceof NotesWriteError
          ? error.message
          : userErrorMessage(error, "Não foi possível resolver o conflito.");
      setConflictErrors((current) => ({ ...current, [conflict.noteId]: message }));
      // Show the versions as they are now, so the next choice applies to them.
      if (error instanceof StaleNoteConflictError) await resync();
    } finally {
      if (token === generationRef.current) setResolvingId(null);
    }
  }

  // ───── What the sync bar shows ─────
  const unsentIds = new Set([
    ...Object.keys(unsent),
    ...(syncResult?.items || [])
      .filter((item) => item.status === "pending" || item.status === "error")
      .map((item) => item.noteId),
  ]);
  const unsentCount = Object.keys(unsent).filter(
    (id) =>
      !syncResult?.items.some((item) => item.noteId === id && (item.status === "pending" || item.status === "error")),
  ).length;
  const pendingCount = (syncResult?.summary.pending || 0) + unsentCount;
  const syncMessage = memberNoteSyncMessage(
    Object.values(unsent)[0] ||
      syncResult?.remoteReadError ||
      syncResult?.items.find((item) => item.status !== "synced" && item.status !== "conflict" && item.error)?.error,
  );

  return {
    userId,
    isDemo,
    notes,
    loadError,
    reload: () => setReloadToken((value) => value + 1),
    save,
    remove,
    sync: {
      result: syncResult,
      conflicts: isDemo ? [] : syncResult?.conflicts || [],
      failed: !isDemo && (localCacheError || Boolean(syncResult?.summary.errors)),
      pendingCount: isDemo ? 0 : pendingCount,
      message: isDemo ? undefined : syncMessage,
      unsentIds: isDemo ? new Set<string>() : unsentIds,
      syncing,
      retryCount,
      localCacheError,
      manualResync,
      resolvingId,
      conflictErrors,
      resolveConflict,
    },
  };
}

export type GameNotesSync = ReturnType<typeof useGameNotes>["sync"];

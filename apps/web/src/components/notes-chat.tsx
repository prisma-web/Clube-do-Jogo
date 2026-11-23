"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import {
  Check,
  ChevronDown,
  Clock3,
  ImagePlus,
  Pencil,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { Game, LocalNote } from "@/lib/types";
import {
  deleteNote,
  getNoteSyncMetadata,
  loadNotes,
  saveNote,
} from "@/lib/local-notes";
import {
  createSupabaseNotesRemote,
  forgetDeletedNote,
  memberNoteSyncMessage,
  NOTE_BODY_MAX_LENGTH,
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
import {
  toUserError,
  UserFacingError,
  userErrorMessage,
} from "@/lib/user-errors";
import { formatDate, formatTime } from "@/lib/utils";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { Skeleton } from "./ui/skeleton";
import { ImageGalleryDialog } from "./game-gallery";
import { useUrlDialog } from "@/hooks/use-url-state";
import { createClient } from "@/lib/supabase/client";

function dateKey(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Fortaleza",
  }).format(new Date(value));
}

function resolutionLabel(resolution: NotesConflictResolution): string {
  switch (resolution) {
    case "use-local":
      return "Manter minha versão";
    case "use-remote":
      return "Usar versão do servidor";
    case "restore-local":
      return "Restaurar minha versão";
    case "accept-remote-deletion":
      return "Aceitar exclusão";
    default:
      return resolution;
  }
}

const ACCEPTED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];
// Photos are re-encoded before saving; the original may be much larger than what is stored.
const MAX_SOURCE_IMAGE_BYTES = 25_000_000;
// guard_personal_payload refuses image data URLs above 1 500 000 characters; keep a margin.
const MAX_IMAGE_DATA_URL_LENGTH = 1_400_000;
// GIFs are stored as they are (re-encoding would drop the animation): base64 adds a third.
const MAX_GIF_BYTES = 1_000_000;
const IMAGE_MAX_SIDE = 1600;
const IMAGE_ENCODINGS: Array<[side: number, quality: number]> = [
  [1600, 0.82],
  [1600, 0.7],
  [1280, 0.7],
  [1024, 0.65],
  [800, 0.6],
];
const BODY_COUNTER_FROM = NOTE_BODY_MAX_LENGTH - 1000;
const LONG_PRESS_MS = 520;
const LONG_PRESS_TOLERANCE_PX = 10;

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * Photos from phones are several MB and notes sync as base64 rows, so images are stored at most
 * 1600 px on the longest side, as WebP (JPEG where the browser cannot encode WebP), stepping
 * size and quality down until the data URL fits the server limit. GIFs keep their animation and
 * are stored as they are.
 */
async function prepareNoteImage(file: File): Promise<string> {
  if (file.type === "image/gif") return readAsDataUrl(file);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // Undecodable here: send the original only if it already fits.
    return readAsDataUrl(file);
  }
  try {
    const original =
      file.size * 1.4 < MAX_IMAGE_DATA_URL_LENGTH &&
      Math.max(bitmap.width, bitmap.height) <= IMAGE_MAX_SIDE
        ? await readAsDataUrl(file)
        : null;
    let smallest = original;
    for (const [side, quality] of IMAGE_ENCODINGS) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) break;
      context.drawImage(bitmap, 0, 0, width, height);
      let encoded = canvas.toDataURL("image/webp", quality);
      if (!encoded.startsWith("data:image/webp")) {
        // JPEG has no transparency: paint transparent areas white instead of black.
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        encoded = canvas.toDataURL("image/jpeg", quality);
      }
      if (!smallest || encoded.length < smallest.length) smallest = encoded;
      if (smallest.length <= MAX_IMAGE_DATA_URL_LENGTH) break;
    }
    return smallest || readAsDataUrl(file);
  } finally {
    bitmap.close();
  }
}

function sortByCreation(notes: LocalNote[]) {
  return [...notes].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function upsertNote(notes: LocalNote[], note: LocalNote) {
  return sortByCreation([...notes.filter((item) => item.id !== note.id), note]);
}

type NotesChatProps = { game: Game; snapshotMonth?: string };

export function NotesChat(props: NotesChatProps) {
  const { user, isDemo } = useApp();
  const { clubId } = useClub();
  return (
    <ScopedNotesChat
      key={`${user?.id}:${isDemo}:${clubId}:${props.game.id}:${props.snapshotMonth || "live"}`}
      {...props}
    />
  );
}

function ScopedNotesChat({ game, snapshotMonth }: NotesChatProps) {
  // Notes are personal (game_notes is not club-scoped); the club client is needed for
  // cycle_note_snapshots, which belongs to the current club's closed cycles.
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const notesRemote = useMemo(
    () => createSupabaseNotesRemote(supabase),
    [supabase],
  );
  const { user, isDemo, runOptimistic, notify } = useApp();
  const userId = user!.id;
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [syncResult, setSyncResult] = useState<NotesSyncResult>();
  const [localCacheError, setLocalCacheError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [conflictErrors, setConflictErrors] = useState<Record<string, string>>(
    {},
  );
  // Notes saved on this device whose upload failed (offline, rate limit) since the last sync,
  // with the raw failure reason.
  const [unsent, setUnsent] = useState<Record<string, string>>({});
  const generationRef = useRef(0);
  const [body, setBody] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string>();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menuNoteId, setMenuNoteId] = useState<string | null>(null);
  const [imageError, setImageError] = useState("");
  const [preparingImage, setPreparingImage] = useState(false);
  const gallery = useUrlDialog("gallery", {
    source: `notes-${game.id}-${snapshotMonth || "latest"}`,
  });
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdOrigin = useRef<{ x: number; y: number } | null>(null);
  // The finger that long-pressed lifts after the menu opened; that lift is not a dismissal.
  const longPressOpened = useRef(false);
  // Writes in flight: a sync that started before them must not hide or resurrect these notes.
  const savingRef = useRef(new Map<string, LocalNote>());
  const deletingRef = useRef(new Set<string>());
  const composerRef = useRef({ body, imageDataUrl, editingId });
  const imagePickRef = useRef(0);

  useEffect(() => {
    composerRef.current = { body, imageDataUrl, editingId };
  }, [body, imageDataUrl, editingId]);

  const withWritesInFlight = useCallback((items: LocalNote[]) => {
    let merged = items.filter((note) => !deletingRef.current.has(note.id));
    for (const note of savingRef.current.values())
      merged = upsertNote(merged, note);
    return merged;
  }, []);

  const clearHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    holdOrigin.current = null;
  }, []);

  useEffect(() => clearHold, [clearHold]);

  useEffect(() => {
    let alive = true;
    generationRef.current += 1;
    const context = { userId, gameId: game.id };
    void Promise.resolve().then(() => {
      if (!alive) return;
      setLoading(true);
      setLoadError("");
      setSyncResult(undefined);
      setLocalCacheError(false);
      void (async (): Promise<LocalNote[]> => {
        if (isDemo) return loadNotes(userId, game.id);
        if (snapshotMonth) {
          const { data, error } = await supabase
            .from("cycle_note_snapshots")
            .select("note_id,user_id,game_id,body,image_data_url,created_at,updated_at")
            .eq("user_id", userId)
            .eq("cycle_month", snapshotMonth)
            .eq("game_id", game.id)
            .order("created_at");
          if (error) throw error;
          return (data || []).map(
            (note) =>
              ({
                id: note.note_id,
                userId: note.user_id,
                gameId: note.game_id,
                body: note.body,
                imageDataUrl: note.image_data_url || undefined,
                createdAt: note.created_at,
                updatedAt: note.updated_at,
              }) satisfies LocalNote,
          );
        }
        try {
          const result = await syncNotes(context, { remote: notesRemote });
          if (alive) setSyncResult(result);
          return result.notes;
        } catch {
          // This device's storage is unavailable (private mode, quota): show the server copy.
          if (alive) setLocalCacheError(true);
          return notesRemote.list(context);
        }
      })()
        .then((items) => {
          if (alive) setNotes(withWritesInFlight(items));
        })
        .catch((error) => {
          if (alive)
            setLoadError(
              userErrorMessage(error, "Não foi possível carregar as anotações."),
            );
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    });
    return () => {
      alive = false;
      generationRef.current += 1;
    };
  }, [
    game.id,
    isDemo,
    notesRemote,
    reloadToken,
    snapshotMonth,
    supabase,
    userId,
    withWritesInFlight,
  ]);

  useEffect(() => {
    if (!loading && notes.length)
      requestAnimationFrame(() =>
        virtuosoRef.current?.scrollToIndex({
          index: notes.length - 1,
          align: "end",
        }),
      );
  }, [loading, notes.length]);

  const resync = useCallback(
    async (retryRejected = false) => {
      if (isDemo || snapshotMonth) return;
      const token = generationRef.current;
      setSyncing(true);
      try {
        const result = await syncNotes(
          { userId, gameId: game.id },
          { remote: notesRemote },
          { retryRejected },
        );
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
    [game.id, isDemo, notesRemote, snapshotMonth, userId, withWritesInFlight],
  );

  const hasUnsynced =
    Object.keys(unsent).length > 0 ||
    Boolean(syncResult?.summary.pending || syncResult?.summary.errors);
  const resyncRef = useRef(resync);
  const hasUnsyncedRef = useRef(hasUnsynced);
  useEffect(() => {
    resyncRef.current = resync;
    hasUnsyncedRef.current = hasUnsynced;
  }, [hasUnsynced, resync]);

  // Notes kept on this device go out as soon as the connection or the tab comes back.
  useEffect(() => {
    if (isDemo || snapshotMonth) return;
    const retry = () => {
      if (hasUnsyncedRef.current && document.visibilityState === "visible")
        void resyncRef.current();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [isDemo, snapshotMonth]);

  function restoreComposer(
    previousBody: string,
    previousImage: string | undefined,
    previousEditingId: string | null,
  ) {
    // Only when the composer is still empty: the member may already be writing the next note.
    const current = composerRef.current;
    if (current.body || current.imageDataUrl || current.editingId) return;
    setBody(previousBody);
    setImageDataUrl(previousImage);
    setEditingId(previousEditingId);
  }

  async function submit() {
    const trimmed = body.trim();
    if ((!trimmed && !imageDataUrl) || preparingImage) return;
    if (trimmed.length > NOTE_BODY_MAX_LENGTH) {
      notify("A anotação pode ter até 10.000 caracteres.");
      return;
    }
    const previousBody = body;
    const previousImage = imageDataUrl;
    const previousEditingId = editingId;
    const now = new Date().toISOString();
    const existing = editingId
      ? notes.find((note) => note.id === editingId)
      : undefined;
    if (editingId && !existing) return;
    const noteToSave: LocalNote = existing
      ? { ...existing, body: trimmed, imageDataUrl, updatedAt: now }
      : {
          id: crypto.randomUUID(),
          userId,
          gameId: game.id,
          body: trimmed,
          imageDataUrl,
          createdAt: now,
          updatedAt: now,
        };
    setBody("");
    setImageDataUrl(undefined);
    setEditingId(null);
    savingRef.current.set(noteToSave.id, noteToSave);
    let outcome = { status: "synced" } as NoteWriteResult;
    const saved = await runOptimistic(
      existing ? "Salvando anotação…" : "Criando anotação…",
      () => setNotes((current) => upsertNote(current, noteToSave)),
      () =>
        setNotes((current) =>
          existing
            ? upsertNote(current, existing)
            : current.filter((note) => note.id !== noteToSave.id),
        ),
      async () => {
        try {
          if (isDemo) return await saveNote(noteToSave);
          outcome = await writeNote(
            { userId, gameId: game.id },
            noteToSave,
            existing,
            { remote: notesRemote },
          );
        } catch (error) {
          throw error instanceof NotesWriteError
            ? new UserFacingError(error.message)
            : toUserError(error, "Não foi possível salvar a anotação.");
        } finally {
          savingRef.current.delete(noteToSave.id);
        }
      },
    );
    if (!saved) {
      restoreComposer(previousBody, previousImage, previousEditingId);
      return;
    }
    if (outcome.status === "pending") {
      const reason = outcome.error;
      setUnsent((current) => ({ ...current, [noteToSave.id]: reason }));
      notify("Anotação guardada neste aparelho. Ela será enviada quando possível.");
    } else if (outcome.status === "conflict") {
      notify("Esta anotação foi alterada em outro dispositivo. Revise as versões.");
      await resync();
    } else
      setUnsent((current) => {
        if (!(noteToSave.id in current)) return current;
        const next = { ...current };
        delete next[noteToSave.id];
        return next;
      });
  }

  async function pickImage(file?: File) {
    if (!file) return;
    // Mirrors guard_personal_payload, which refuses other formats (e.g. HEIC, SVG).
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setImageError("Use uma imagem PNG, JPEG, WebP ou GIF.");
      return;
    }
    if (file.type === "image/gif" && file.size > MAX_GIF_BYTES) {
      setImageError("Escolha um GIF de até 1 MB.");
      return;
    }
    if (file.size > MAX_SOURCE_IMAGE_BYTES) {
      setImageError("Escolha uma imagem de até 25 MB.");
      return;
    }
    const pick = ++imagePickRef.current;
    setImageError("");
    setPreparingImage(true);
    try {
      const dataUrl = await prepareNoteImage(file);
      if (pick !== imagePickRef.current) return;
      if (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
        setImageError("Esta imagem ficou grande demais. Escolha outra.");
        return;
      }
      setImageDataUrl(dataUrl);
    } catch {
      if (pick === imagePickRef.current)
        setImageError("Não foi possível ler a imagem. Escolha outra.");
    } finally {
      if (pick === imagePickRef.current) setPreparingImage(false);
    }
  }

  function beginEdit(note: LocalNote) {
    clearHold();
    imagePickRef.current += 1;
    setPreparingImage(false);
    setImageError("");
    setEditingId(note.id);
    setBody(note.body);
    setImageDataUrl(note.imageDataUrl);
  }

  function cancelEdit() {
    imagePickRef.current += 1;
    setPreparingImage(false);
    setEditingId(null);
    setBody("");
    setImageDataUrl(undefined);
  }

  async function remove(id: string) {
    clearHold();
    const deleting = notes.find((item) => item.id === id);
    if (!deleting) return;
    const context = { userId, gameId: game.id };
    deletingRef.current.add(id);
    let changedElsewhere = false;
    await runOptimistic(
      "Excluindo anotação…",
      () => setNotes((current) => current.filter((item) => item.id !== id)),
      () => setNotes((current) => upsertNote(current, deleting)),
      async () => {
        try {
          if (isDemo) return await deleteNote(id);
          // The server holds the last confirmed version, which differs from the one on screen
          // when an edit is still waiting to be sent.
          const metadata = await getNoteSyncMetadata(userId, id).catch(
            () => undefined,
          );
          const expectedUpdatedAt =
            metadata?.baselineUpdatedAt || deleting.updatedAt;
          const { data, error } = await supabase
            .from("game_notes")
            .delete()
            .eq("id", id)
            .eq("user_id", userId)
            .eq("game_id", game.id)
            .eq("updated_at", expectedUpdatedAt)
            .select("id");
          if (error) throw error;
          if (!data?.length) {
            const stillRemote = await notesRemote.get(context, id);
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
    setUnsent((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    if (composerRef.current.editingId === id) cancelEdit();
    if (changedElsewhere) await resync();
  }

  function manualResync() {
    setRetryCount((count) => count + 1);
    void resync(true);
  }

  async function resolveConflict(
    conflict: NotesSyncConflict,
    resolution: NotesConflictResolution,
  ) {
    const token = generationRef.current;
    setResolvingId(conflict.noteId);
    setConflictErrors((current) => ({ ...current, [conflict.noteId]: "" }));
    try {
      await resolveNoteConflict(
        { userId, gameId: game.id },
        conflict.noteId,
        resolution,
        { remote: notesRemote },
      );
      if (token !== generationRef.current) return;
      await resync();
    } catch (error) {
      if (token !== generationRef.current) return;
      const message =
        error instanceof StaleNoteConflictError ||
        error instanceof NotesWriteError
          ? error.message
          : userErrorMessage(error, "Não foi possível resolver o conflito.");
      setConflictErrors((current) => ({
        ...current,
        [conflict.noteId]: message,
      }));
      // Show the versions as they are now, so the next choice applies to them.
      if (error instanceof StaleNoteConflictError) await resync();
    } finally {
      if (token === generationRef.current) setResolvingId(null);
    }
  }

  if (loading)
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="ml-auto h-24 w-4/5" />
        <Skeleton className="h-20 w-2/3" />
      </div>
    );
  if (loadError)
    return (
      <div className="grid min-h-60 place-items-center rounded-3xl border border-white/8 bg-[#0c0c0f] p-8 text-center">
        <div>
          <p className="text-sm font-bold text-zinc-300">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadToken((value) => value + 1)}
            className="mt-4 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/15"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  const conflicts = syncResult?.conflicts || [];
  const unsentIds = new Set([
    ...Object.keys(unsent),
    ...(syncResult?.items || [])
      .filter((item) => item.status === "pending" || item.status === "error")
      .map((item) => item.noteId),
  ]);
  const unsentCount = Object.keys(unsent).filter(
    (id) =>
      !syncResult?.items.some(
        (item) =>
          item.noteId === id &&
          (item.status === "pending" || item.status === "error"),
      ),
  ).length;
  const pendingCount = (syncResult?.summary.pending || 0) + unsentCount;
  const syncMessage = memberNoteSyncMessage(
    Object.values(unsent)[0] ||
      syncResult?.remoteReadError ||
      syncResult?.items.find(
        (item) =>
          item.status !== "synced" && item.status !== "conflict" && item.error,
      )?.error,
  );
  const showSyncBar = !isDemo && !snapshotMonth && (syncResult || unsentCount);
  const noteImages = notes.flatMap((note) =>
    note.imageDataUrl ? [note.imageDataUrl] : [],
  );
  const requestedGalleryIndex = Number(gallery.getParam("image") || 0);
  const galleryIndex =
    Number.isInteger(requestedGalleryIndex) &&
    requestedGalleryIndex >= 0 &&
    requestedGalleryIndex < noteImages.length
      ? requestedGalleryIndex
      : 0;

  return (
    <div className="notes-panel overflow-hidden rounded-3xl border border-white/8 bg-[radial-gradient(circle_at_20%_0%,rgba(124,58,237,.08),transparent_45%),#0c0c0f]">
      <div
        className="border-b border-white/8 px-4 py-3"
        data-note-sync-conflicts={syncResult?.summary.conflicts || 0}
        data-note-sync-errors={
          (syncResult?.summary.errors || 0) + Number(localCacheError)
        }
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold">Minhas anotações</h2>
          {!isDemo &&
            !snapshotMonth &&
            (syncResult?.summary.conflicts ||
              syncResult?.summary.errors ||
              localCacheError) && (
              <span className="text-[10px] font-bold text-amber-300">
                {(syncResult?.summary.conflicts || 0) > 0
                  ? `${syncResult!.summary.conflicts} conflito(s)`
                  : "Falha ao sincronizar"}
              </span>
            )}
        </div>
        {showSyncBar ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-bold text-zinc-500">
            {syncResult && (
              <span>{syncResult.summary.synced} sincronizada(s)</span>
            )}
            {pendingCount > 0 && (
              <span className="text-amber-300">
                {pendingCount} pendente(s)
              </span>
            )}
            {((syncResult?.summary.errors || 0) > 0 || localCacheError) && (
              <span className="text-red-300">
                Falha na sincronização
                {retryCount > 0 ? ` · tentativa ${retryCount}` : ""}
              </span>
            )}
            {((syncResult?.summary.conflicts || 0) > 0 ||
              (syncResult?.summary.errors || 0) > 0 ||
              pendingCount > 0 ||
              Boolean(syncResult?.remoteReadError) ||
              localCacheError) && (
              <button
                type="button"
                onClick={manualResync}
                disabled={syncing}
                className="rounded-full bg-white/10 px-2 py-1 text-zinc-300 transition hover:bg-white/15 disabled:opacity-50"
              >
                {syncing ? "Sincronizando…" : "Sincronizar novamente"}
              </button>
            )}
            {syncMessage && (
              <span className="basis-full font-medium text-zinc-400">
                {syncMessage}
              </span>
            )}
          </div>
        ) : null}
      </div>
      {!isDemo && !snapshotMonth && conflicts.length > 0 && (
        <div className="space-y-3 border-b border-white/8 bg-amber-500/5 p-4">
          <p className="text-xs font-bold text-amber-200">
            {conflicts.length}{" "}
            {conflicts.length === 1 ? "anotação precisa" : "anotações precisam"}{" "}
            de revisão
          </p>
          {conflicts.map((conflict) => (
            <div
              key={conflict.noteId}
              className="rounded-2xl border border-amber-400/20 bg-black/30 p-3"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-white/5 p-2">
                  <p className="text-[10px] font-bold uppercase text-zinc-500">
                    Sua versão
                  </p>
                  {conflict.local.imageDataUrl && (
                    <img
                      src={conflict.local.imageDataUrl}
                      alt="Imagem da sua versão"
                      className="mt-1 h-20 w-full rounded-lg object-cover"
                    />
                  )}
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs text-zinc-300">
                    {conflict.local.body || "(sem texto)"}
                  </p>
                  <p className="mt-1 text-[10px] text-zinc-600">
                    {formatDate(conflict.local.updatedAt)} ·{" "}
                    {formatTime(conflict.local.updatedAt)}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-2">
                  <p className="text-[10px] font-bold uppercase text-zinc-500">
                    Versão do servidor
                  </p>
                  {conflict.remote ? (
                    <>
                      {conflict.remote.imageDataUrl && (
                        <img
                          src={conflict.remote.imageDataUrl}
                          alt="Imagem da versão do servidor"
                          className="mt-1 h-20 w-full rounded-lg object-cover"
                        />
                      )}
                      <p className="mt-1 whitespace-pre-wrap break-words text-xs text-zinc-300">
                        {conflict.remote.body || "(sem texto)"}
                      </p>
                      <p className="mt-1 text-[10px] text-zinc-600">
                        {formatDate(conflict.remote.updatedAt)} ·{" "}
                        {formatTime(conflict.remote.updatedAt)}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-zinc-500">
                      Removida no servidor.
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {conflict.resolutions.map((resolution) => (
                  <button
                    key={resolution}
                    type="button"
                    disabled={resolvingId === conflict.noteId}
                    onClick={() => void resolveConflict(conflict, resolution)}
                    className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-zinc-200 transition hover:bg-white/15 disabled:opacity-50"
                  >
                    {resolvingId === conflict.noteId
                      ? "Aplicando…"
                      : resolutionLabel(resolution)}
                  </button>
                ))}
              </div>
              {conflictErrors[conflict.noteId] && (
                <p className="mt-2 text-[10px] font-bold text-red-300">
                  {conflictErrors[conflict.noteId]}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="h-[min(56dvh,560px)] min-h-80">
        {notes.length === 0 ? (
          <div className="grid h-full place-items-center px-8 text-center">
            <div>
              <Pencil className="mx-auto size-7 text-zinc-700" />
              <p className="mt-3 text-sm font-bold text-zinc-400">
                {snapshotMonth
                  ? "Nenhuma anotação neste ciclo"
                  : "Guarde ideias para a reunião"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                {snapshotMonth
                  ? "Não havia anotações registradas quando o ciclo foi encerrado."
                  : "Registre detalhes, teorias e momentos do jogo conforme avança."}
              </p>
            </div>
          </div>
        ) : (
          <Virtuoso
            ref={virtuosoRef}
            data={notes}
            followOutput="smooth"
            itemContent={(index, note) => {
              const showDate =
                index === 0 ||
                dateKey(notes[index - 1].createdAt) !== dateKey(note.createdAt);
              return (
                <div className="px-3">
                  {showDate && (
                    <div className="my-4 text-center">
                      <span className="rounded-full border border-white/8 bg-zinc-900 px-3 py-1 text-[10px] font-bold text-zinc-500">
                        {formatDate(note.createdAt)}
                      </span>
                    </div>
                  )}
                  <div className="mb-2 flex justify-end">
                    <div
                      onPointerDown={(event) => {
                        // Long press opens the menu on touch screens; a mouse uses the chevron.
                        clearHold();
                        if (snapshotMonth || event.pointerType !== "touch")
                          return;
                        holdOrigin.current = {
                          x: event.clientX,
                          y: event.clientY,
                        };
                        holdTimer.current = setTimeout(() => {
                          holdTimer.current = null;
                          longPressOpened.current = true;
                          setMenuNoteId(note.id);
                        }, LONG_PRESS_MS);
                      }}
                      onPointerMove={(event) => {
                        const origin = holdOrigin.current;
                        if (
                          origin &&
                          Math.hypot(
                            event.clientX - origin.x,
                            event.clientY - origin.y,
                          ) > LONG_PRESS_TOLERANCE_PX
                        )
                          clearHold();
                      }}
                      onPointerUp={() => {
                        clearHold();
                        if (longPressOpened.current)
                          setTimeout(() => {
                            longPressOpened.current = false;
                          }, 400);
                      }}
                      onPointerCancel={clearHold}
                      onPointerLeave={clearHold}
                      className="notes-message relative min-w-36 max-w-[88%] overflow-hidden rounded-2xl rounded-br-md border border-violet-400/15 bg-violet-600/18 shadow-sm"
                    >
                      {!snapshotMonth && (
                        <DropdownMenu.Root
                          open={menuNoteId === note.id}
                          onOpenChange={(open) => {
                            clearHold();
                            setMenuNoteId(open ? note.id : null);
                          }}
                        >
                          <DropdownMenu.Trigger
                            onPointerDown={(event) => {
                              event.stopPropagation();
                              clearHold();
                            }}
                            aria-label="Opções da anotação"
                            className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full text-white/55 transition hover:text-white"
                          >
                            <ChevronDown className="size-3.5" />
                          </DropdownMenu.Trigger>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content
                              align="end"
                              onInteractOutside={(event) => {
                                if (longPressOpened.current)
                                  event.preventDefault();
                              }}
                              className="app-popup animated-popup z-[100] min-w-36 rounded-xl border border-white/10 bg-zinc-900 p-1 shadow-xl"
                            >
                              <DropdownMenu.Item
                                onSelect={(event) => {
                                  // The menu can open under the finger: lifting it is not a choice.
                                  if (longPressOpened.current)
                                    return event.preventDefault();
                                  beginEdit(note);
                                }}
                                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-zinc-300 outline-none data-[highlighted]:bg-white/8"
                              >
                                <Pencil className="size-3.5" />
                                Editar
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                onSelect={(event) => {
                                  if (longPressOpened.current)
                                    return event.preventDefault();
                                  void remove(note.id);
                                }}
                                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-red-300 outline-none data-[highlighted]:bg-red-500/10"
                              >
                                <Trash2 className="size-3.5" />
                                Excluir
                              </DropdownMenu.Item>
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                      )}
                      {note.imageDataUrl && (
                        <button
                          onClick={() =>
                            gallery.show({
                              image: noteImages.indexOf(note.imageDataUrl!),
                            })
                          }
                          onPointerDown={(event) => event.stopPropagation()}
                          onPointerUp={(event) => event.stopPropagation()}
                          className="notes-image group relative block w-full cursor-zoom-in overflow-hidden"
                        >
                          <img
                            src={note.imageDataUrl}
                            alt="Abrir imagem anexada à anotação"
                            className="block aspect-video max-h-72 w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                          />
                          <span className="notes-image-overlay pointer-events-none absolute inset-0 transition" />
                        </button>
                      )}
                      {(note.body || !note.imageDataUrl) && (
                        <p
                          className={`whitespace-pre-wrap break-words pb-2 pl-3 pt-4 text-sm leading-relaxed text-zinc-100 ${snapshotMonth ? "pr-3" : "pr-12"}`}
                        >
                          {note.body}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-1 px-3 pb-2 text-[9px] text-violet-200/45">
                        {note.updatedAt !== note.createdAt && "editada · "}
                        {formatTime(note.createdAt)}
                        {!isDemo && !snapshotMonth && unsentIds.has(note.id) ? (
                          <Clock3
                            className="size-3 text-amber-300/80"
                            aria-label="Aguardando envio"
                          />
                        ) : (
                          <Check className="size-3" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }}
          />
        )}
      </div>
      {!snapshotMonth && (
        <div className="border-t border-white/8 bg-black/20 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <>
            {editingId && (
              <div className="mb-2 flex items-center justify-between rounded-xl bg-violet-500/10 px-3 py-2 text-[11px] text-violet-300">
                <span className="truncate">Editando anotação</span>
                <button
                  aria-label="Cancelar edição"
                  onClick={cancelEdit}
                  className="grid size-6 place-items-center"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}
            {imageError && (
              <div className="mb-2 text-[10px] font-bold text-red-300">
                {imageError}
              </div>
            )}
            {preparingImage && (
              <div className="mb-2 text-[10px] font-bold text-zinc-400">
                Preparando imagem…
              </div>
            )}
            {imageDataUrl && (
              <div className="relative mb-2 inline-block">
                <img
                  src={imageDataUrl}
                  alt="Prévia"
                  className="h-20 max-w-40 rounded-xl object-cover"
                />
                <button
                  aria-label="Remover imagem"
                  onClick={() => setImageDataUrl(undefined)}
                  className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-zinc-100 text-zinc-950"
                >
                  <X className="size-3" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <label
                aria-label={imageDataUrl ? "Trocar imagem" : "Anexar imagem"}
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-white/5 text-zinc-400 transition hover:bg-white/10"
              >
                <ImagePlus className="size-4" />
                <input
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES.join(",")}
                  className="sr-only"
                  onChange={(event) => {
                    void pickImage(event.target.files?.[0]);
                    // Allows picking the same file again after removing it or after an error.
                    event.target.value = "";
                  }}
                />
              </label>
              <textarea
                value={body}
                maxLength={NOTE_BODY_MAX_LENGTH}
                onChange={(event) => setBody(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                rows={1}
                placeholder="Anote uma ideia…"
                className="max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-[20px] border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-violet-500"
              />
              <button
                aria-label="Salvar anotação"
                onClick={() => void submit()}
                disabled={(!body.trim() && !imageDataUrl) || preparingImage}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-violet-600 text-white transition active:scale-90 disabled:bg-zinc-800 disabled:text-zinc-600"
              >
                <Send className="size-4" />
              </button>
            </div>
            {body.length >= BODY_COUNTER_FROM && (
              <div
                className={`mt-1 text-right text-[10px] font-bold ${body.length >= NOTE_BODY_MAX_LENGTH ? "text-red-300" : "text-zinc-500"}`}
              >
                {body.length.toLocaleString("pt-BR")} /{" "}
                {NOTE_BODY_MAX_LENGTH.toLocaleString("pt-BR")}
              </div>
            )}
          </>
        </div>
      )}
      <ImageGalleryDialog
        title="anotações"
        images={noteImages}
        open={gallery.open}
        onOpenChange={(open) => {
          if (!open) gallery.close();
        }}
        activeIndex={galleryIndex}
        onActiveIndexChange={(index) => gallery.setParam("image", index)}
      />
    </div>
  );
}

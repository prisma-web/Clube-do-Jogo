"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, CloudOff, Crown, NotebookPen } from "lucide-react";
import { formatPartialDate, todayISO, type NoteSeparator } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { ComposerDock } from "@/components/conversation/composer";
import { personal } from "@/components/diary/scope";
import { Stars } from "@/components/diary/stars";
import { ImageGalleryDialog } from "@/components/game-gallery";
import { useGameRegistros } from "@/components/registros/use-registros";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useAppBack } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { NotesTimelineSkeleton } from "./skeleton";
import { useBottomAnchor, useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { replaceUrlParams, useUrlDialog, useUrlParams } from "@/hooks/use-url-state";
import { fetchGame } from "@/lib/data";
import { distanceToPageEnd, isRestoringScroll, revealElement, scrollToPageEnd } from "@/lib/scroll-restoration";
import { createClient } from "@/lib/supabase/client";
import type { Game, LocalNote } from "@/lib/types";
import { formatDayHeading } from "@/lib/when";
import { NoteComposer, type NoteDraft } from "./note-composer";
import { NoteEntry } from "./note-entry";
import { noteImageCaption, noteImages } from "./note-media";
import { NotesSyncPanel } from "./notes-sync-panel";
import { buildTimeline, type TimelineSegment } from "./periods";
import { useCyclePeriods } from "./use-cycle-periods";
import { useGameNotes } from "./use-game-notes";

const NEAR_END = 140;
const UNDO_MS = 6000;
const HIGHLIGHT_MS = 1600;

export function NotesJournalHeader({ gameId, game, count }: { gameId: string; game?: Game | null; count?: number }) {
  const back = useAppBack(`/jogos/${gameId}`);
  return (
    <header className="min-w-0">
      <button
        type="button"
        onClick={back}
        className="-ml-2 inline-flex min-h-11 max-w-full items-center gap-0.5 rounded-button pl-1 pr-3 text-body text-accent-text transition-colors hover:bg-fill-4"
      >
        <ChevronLeft aria-hidden className="size-5 shrink-0" strokeWidth={2.4} />
        <span className="truncate">{game?.title || "Voltar"}</span>
      </button>
      <div className="mt-2 flex items-center gap-4">
        {game ? (
          <Link href={`/jogos/${gameId}`} aria-label={`Abrir ${game.title}`} className="shrink-0">
            <Poster src={game.image_url} title={game.title} thumb eager className="w-14 sm:w-16" />
          </Link>
        ) : (
          <Skeleton className="aspect-[3/4] w-14 shrink-0 rounded-[8px] sm:w-16" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-title1 text-label sm:text-large-title">Anotações</h1>
          <p className="mt-0.5 truncate text-subhead text-label-2">
            {count ? `${count === 1 ? "1 anotação" : `${count} anotações`} · ` : ""}só você vê
          </p>
        </div>
      </div>
    </header>
  );
}

function RegistroSeparator({ separator }: { separator: NoteSeparator }) {
  return (
    <p className="flex items-center gap-3 text-footnote text-label-2">
      <span aria-hidden className="h-px min-w-4 flex-1 bg-separator" />
      <span className="flex min-w-0 items-center gap-1.5">
        <span>
          <span className="font-semibold text-label">{separator.label}</span> · {formatPartialDate(separator.date, todayISO())}
        </span>
        <Stars rating={separator.rating} size="sm" />
      </span>
      <span aria-hidden className="h-px min-w-4 flex-1 bg-separator" />
    </p>
  );
}

function Timeline({
  segments,
  pendingIds,
  editingId,
  highlightedId,
  onOpenImage,
  onEdit,
  onDelete,
}: {
  segments: TimelineSegment<LocalNote>[];
  pendingIds?: Set<string>;
  editingId?: string | null;
  highlightedId?: string | null;
  onOpenImage: (note: LocalNote) => void;
  onEdit?: (note: LocalNote) => void;
  onDelete?: (note: LocalNote) => void;
}) {
  return (
    <ol className="space-y-7" aria-label="Linha do tempo das anotações">
      {segments.map((segment) => {
        const entries = segment.entries.map((entry) =>
          entry.kind === "separator" ? (
            <RegistroSeparator key={entry.id} separator={entry} />
          ) : (
          <section key={entry.key} aria-label={formatDayHeading(entry.date)} className="space-y-2.5">
            <h2 className="px-1 text-footnote font-semibold text-label-2">{formatDayHeading(entry.date)}</h2>
            {entry.notes.map((note) => (
              <NoteEntry
                key={note.id}
                note={note}
                pending={pendingIds?.has(note.id)}
                editing={editingId === note.id}
                highlighted={highlightedId === note.id}
                onOpenImage={onOpenImage}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </section>
          ),
        );
        return (
          <li key={segment.key}>
            {segment.label ? (
              <div className="relative pl-3 sm:pl-4">
                <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-accent" />
                <p className="mb-3 flex items-center gap-1.5 text-footnote font-semibold text-accent-text">
                  <Crown aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0">{segment.label}</span>
                </p>
                <div className="space-y-6">{entries}</div>
              </div>
            ) : (
              <div className="space-y-6">{entries}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export const GameNotesJournal = personal(function GameNotesJournal({ gameId }: { gameId: string }) {
  const { user, isDemo } = useApp();
  return <Journal key={`${user?.id}:${isDemo}:${gameId}`} gameId={gameId} />;
});

function Journal({ gameId }: { gameId: string }) {
  const { isDemo } = useApp();
  const state = useGameNotes(gameId);
  const { notes, sync } = state;
  const periods = useCyclePeriods(gameId);
  const registros = useGameRegistros(gameId).data?.registros;
  const gameQuery = useStaleQuery(`game:${gameId}`, () => fetchGame(createClient(), gameId, isDemo));
  const game = gameQuery.data;
  const [column, setColumn] = useState<HTMLElement | null>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const [editing, setEditing] = useState<LocalNote | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const gallery = useUrlDialog("gallery", { source: `notes-${gameId}` });
  const toast = useToast();

  const visibleNotes = useMemo(
    () => (notes && hidden.size ? notes.filter((note) => !hidden.has(note.id)) : notes),
    [hidden, notes],
  );
  const segments = useMemo(() => buildTimeline(visibleNotes || [], periods, registros), [periods, registros, visibleNotes]);
  const gallerySet = useMemo(() => noteImages(visibleNotes || []), [visibleNotes]);
  const { images } = gallerySet;
  const captions = useMemo(
    () =>
      gallerySet.noteIds.map((id) => {
        const note = visibleNotes?.find((item) => item.id === id);
        return note ? noteImageCaption(note.createdAt) : null;
      }),
    [gallerySet, visibleNotes],
  );
  const requestedImage = Number(gallery.getParam("image") || 0);
  const galleryIndex =
    Number.isInteger(requestedImage) && requestedImage >= 0 && requestedImage < images.length ? requestedImage : 0;

  const pinned = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      pinned.current = distanceToPageEnd() < NEAR_END;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current || !notes?.length) return;
    opened.current = true;
    if (isRestoringScroll() || new URLSearchParams(window.location.search).get("nota")) {
      pinned.current = false;
      return;
    }
    scrollToPageEnd();
    requestAnimationFrame(() => {
      if (pinned.current) scrollToPageEnd();
    });
  }, [notes]);
  const keyboard = useKeyboardInset();
  useLayoutEffect(() => {
    if (pinned.current && opened.current) scrollToPageEnd("auto");
  }, [dockHeight, keyboard]);
  useBottomAnchor(() => pinned.current && opened.current, scrollToPageEnd);

  const { save, userId } = state;
  const submit = useCallback(
    async (draft: NoteDraft, editingNote: LocalNote | null) => {
      const now = new Date().toISOString();
      const note: LocalNote = editingNote
        ? { ...editingNote, body: draft.body, imageDataUrl: draft.imageDataUrl, updatedAt: now }
        : {
            id: crypto.randomUUID(),
            userId,
            gameId,
            body: draft.body,
            imageDataUrl: draft.imageDataUrl,
            createdAt: now,
            updatedAt: now,
          };
      if (!editingNote) {
        pinned.current = true;
        opened.current = true;
        requestAnimationFrame(() => scrollToPageEnd("smooth"));
      }
      return save(note, editingNote || undefined);
    },
    [gameId, save, userId],
  );

  const openImage = useCallback(
    (note: LocalNote) => gallery.show({ image: Math.max(0, gallerySet.indexOf(note.id)) }),
    [gallery, gallerySet],
  );

  const highlightTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);
  const focusNote = useCallback((id: string) => {
    const element = document.getElementById(`note-${id}`);
    if (!element) return false;
    pinned.current = false;
    revealElement(element, "center");
    window.clearTimeout(highlightTimer.current);
    setHighlightedId(id);
    highlightTimer.current = window.setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return true;
  }, []);

  const params = useUrlParams();
  const requestedNote = params.get("nota");
  useEffect(() => {
    if (!requestedNote || !visibleNotes) return;
    const found = visibleNotes.some((note) => note.id === requestedNote);
    const frame = requestAnimationFrame(() => {
      if (found) focusNote(requestedNote);
      replaceUrlParams({ nota: null });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusNote, requestedNote, visibleNotes]);

  const focusAfterViewer = useRef<string | null>(null);
  const showImageNote = useCallback(
    (index: number) => {
      focusAfterViewer.current = gallerySet.noteIds[index] ?? null;
      gallery.close();
    },
    [gallery, gallerySet],
  );
  const viewerClosed = useCallback(() => {
    const id = focusAfterViewer.current;
    focusAfterViewer.current = null;
    if (id) focusNote(id);
  }, [focusNote]);

  const removeNote = useRef(state.remove);
  useEffect(() => {
    removeNote.current = state.remove;
  });
  const pendingDeletes = useRef(new Map<string, number>());
  const unhide = useCallback((id: string) => {
    setHidden((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }, []);
  const commitDelete = useCallback(
    (id: string) => {
      const timer = pendingDeletes.current.get(id);
      if (timer === undefined) return;
      window.clearTimeout(timer);
      pendingDeletes.current.delete(id);
      void removeNote.current(id).finally(() => unhide(id));
    },
    [unhide],
  );
  useEffect(() => {
    const pending = pendingDeletes.current;
    const flush = () => {
      for (const id of Array.from(pending.keys())) commitDelete(id);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [commitDelete]);
  const deleteWithUndo = useCallback(
    (note: LocalNote) => {
      if (pendingDeletes.current.has(note.id)) return;
      setEditing((current) => (current?.id === note.id ? null : current));
      setHidden((current) => new Set(current).add(note.id));
      pendingDeletes.current.set(
        note.id,
        window.setTimeout(() => commitDelete(note.id), UNDO_MS),
      );
      toast.show({
        message: "Anotação excluída.",
        duration: UNDO_MS,
        undo: () => {
          const timer = pendingDeletes.current.get(note.id);
          if (timer === undefined) return;
          window.clearTimeout(timer);
          pendingDeletes.current.delete(note.id);
          unhide(note.id);
        },
      });
    },
    [commitDelete, toast, unhide],
  );

  const ready = notes !== null;
  return (
    <div ref={setColumn} className="mx-auto w-full max-w-[720px] space-y-6">
      <NotesJournalHeader gameId={gameId} game={game} count={visibleNotes?.length} />
      <NotesSyncPanel sync={sync} />
      {state.loadError && !ready ? (
        <EmptyState
          icon={<CloudOff />}
          title={state.loadError}
          action={
            <Button variant="tinted" onClick={state.reload}>
              Tentar novamente
            </Button>
          }
        />
      ) : (
        <DelayedSkeleton loading={!ready} fallback={<NotesTimelineSkeleton />}>
          {visibleNotes?.length ? (
            <Timeline
              segments={segments}
              pendingIds={sync.unsentIds}
              editingId={editing?.id}
              highlightedId={highlightedId}
              onOpenImage={openImage}
              onEdit={setEditing}
              onDelete={deleteWithUndo}
            />
          ) : (
            <EmptyState
              icon={<NotebookPen />}
              title={game ? `Seu diário de ${game.title}` : "Seu diário deste jogo"}
              message="Só você vê estas anotações; elas não vão para nenhum clube."
            />
          )}
        </DelayedSkeleton>
      )}
      <div
        aria-hidden
        style={{ height: (dockHeight ? dockHeight : 64) + keyboard }}
        className="max-[900px]:[html[data-kb-open]_&]:-mb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+0.75rem)]"
      />
      <ComposerDock anchor={column} onHeight={setDockHeight}>
        <NoteComposer
          gameId={gameId}
          draftKey={`clube-do-jogo:note-draft:${userId}:${gameId}`}
          disabled={!ready}
          editing={editing}
          onCancelEdit={() => setEditing(null)}
          onSubmit={submit}
        />
      </ComposerDock>
      <ImageGalleryDialog
        title={game ? `anotações de ${game.title}` : "anotações"}
        images={images}
        open={gallery.open}
        onOpenChange={(open) => {
          if (!open) gallery.close();
        }}
        activeIndex={galleryIndex}
        onActiveIndexChange={(index) => gallery.setParam("image", index)}
        captions={captions}
        onCaption={showImageNote}
        onClosed={viewerClosed}
      />
    </div>
  );
}

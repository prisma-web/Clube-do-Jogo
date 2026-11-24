"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, CloudOff, Crown, NotebookPen } from "lucide-react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { ComposerDock } from "@/components/conversation/composer";
import { ImageGalleryDialog } from "@/components/game-gallery";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { useAppBack } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { NotesTimelineSkeleton } from "./skeleton";
import { useBottomAnchor, useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog } from "@/hooks/use-url-state";
import { fetchGame } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";
import type { Game, LocalNote } from "@/lib/types";
import { formatDayHeading } from "@/lib/when";
import { NoteComposer, type NoteDraft } from "./note-composer";
import { NoteEntry } from "./note-entry";
import { NotesSyncPanel } from "./notes-sync-panel";
import { buildTimeline, type TimelineSegment } from "./periods";
import { useCyclePeriods } from "./use-cycle-periods";
import { useGameNotes } from "./use-game-notes";

/** How close to the end of the page still counts as "reading the latest entries". */
const NEAR_END = 140;

function distanceToEnd() {
  return document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
}

function scrollToEnd(behavior: ScrollBehavior = "instant") {
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
}

/** The cover, "Anotações" and the game's title, under a back button that names the game. */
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

function Timeline({
  segments,
  pendingIds,
  editingId,
  onOpenImage,
  onEdit,
  onDelete,
}: {
  segments: TimelineSegment<LocalNote>[];
  pendingIds?: Set<string>;
  editingId?: string | null;
  onOpenImage: (note: LocalNote) => void;
  onEdit?: (note: LocalNote) => void;
  onDelete?: (note: LocalNote) => void;
}) {
  return (
    <ol className="space-y-7" aria-label="Linha do tempo das anotações">
      {segments.map((segment) => {
        const days = segment.days.map((day) => (
          <section key={day.key} aria-label={formatDayHeading(day.date)} className="space-y-2.5">
            <h2 className="px-1 text-footnote font-semibold text-label-2">{formatDayHeading(day.date)}</h2>
            {day.notes.map((note) => (
              <NoteEntry
                key={note.id}
                note={note}
                pending={pendingIds?.has(note.id)}
                editing={editingId === note.id}
                onOpenImage={onOpenImage}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </section>
        ));
        return (
          <li key={segment.key}>
            {segment.label ? (
              // A straight accent bar marks the run of entries written during a club's cycle (drawn as a
              // fill: some themes recolor every border inside the page).
              <div className="relative pl-3 sm:pl-4">
                <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-accent" />
                <p className="mb-3 flex items-center gap-1.5 text-footnote font-semibold text-accent-text">
                  <Crown aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0">{segment.label}</span>
                </p>
                <div className="space-y-6">{days}</div>
              </div>
            ) : (
              <div className="space-y-6">{days}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The personal journal of one game, on its own page: a timeline of entries (text and images) grouped by
 * day, marked where the game was a club's cycle game, with the field pinned at the bottom. Notes are
 * personal: no club is read here, except to name the cycle periods.
 */
export function GameNotesJournal({ gameId }: { gameId: string }) {
  const { user, isDemo } = useApp();
  return <Journal key={`${user?.id}:${isDemo}:${gameId}`} gameId={gameId} />;
}

function Journal({ gameId }: { gameId: string }) {
  const { isDemo } = useApp();
  const state = useGameNotes(gameId);
  const { notes, sync } = state;
  const periods = useCyclePeriods(gameId);
  // Same key as the game page: coming from it, the header is already there.
  const gameQuery = useStaleQuery(`game:${gameId}`, () => fetchGame(createClient(), gameId, isDemo));
  const game = gameQuery.data;
  const [column, setColumn] = useState<HTMLElement | null>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const [editing, setEditing] = useState<LocalNote | null>(null);
  const [deleting, setDeleting] = useState<LocalNote | null>(null);
  const gallery = useUrlDialog("gallery", { source: `notes-${gameId}` });

  const segments = useMemo(() => buildTimeline(notes || [], periods), [notes, periods]);
  const images = useMemo(
    () => (notes || []).flatMap((note) => (note.imageDataUrl ? [note.imageDataUrl] : [])),
    [notes],
  );
  const requestedImage = Number(gallery.getParam("image") || 0);
  const galleryIndex =
    Number.isInteger(requestedImage) && requestedImage >= 0 && requestedImage < images.length ? requestedImage : 0;

  // ───── Scroll: the journal opens at its latest entry, next to the field ─────
  const pinned = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      pinned.current = distanceToEnd() < NEAR_END;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current || !notes?.length) return;
    opened.current = true;
    scrollToEnd();
    // The router scrolls to the top of a new page after this effect; go back to the end before painting.
    requestAnimationFrame(() => {
      if (pinned.current) scrollToEnd();
    });
  }, [notes]);
  // The field grew (more lines, an image) or the keyboard covers more of the page (iOS): someone at the end
  // stays at the end.
  const keyboard = useKeyboardInset();
  useLayoutEffect(() => {
    if (pinned.current && opened.current) scrollToEnd();
  }, [dockHeight, keyboard]);
  // The keyboard opened or closed (Android: the page itself got shorter or taller), or the phone turned.
  useBottomAnchor(() => pinned.current && opened.current, scrollToEnd);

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
        requestAnimationFrame(() => scrollToEnd("smooth"));
      }
      return save(note, editingNote || undefined);
    },
    [gameId, save, userId],
  );

  const openImage = useCallback(
    (note: LocalNote) => gallery.show({ image: images.indexOf(note.imageDataUrl!) }),
    [gallery, images],
  );

  const ready = notes !== null;
  return (
    <div ref={setColumn} className="mx-auto w-full max-w-[720px] space-y-6">
      <NotesJournalHeader gameId={gameId} game={game} count={notes?.length} />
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
          {notes?.length ? (
            <Timeline
              segments={segments}
              pendingIds={sync.unsentIds}
              editingId={editing?.id}
              onOpenImage={openImage}
              onEdit={setEditing}
              onDelete={setDeleting}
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
      {/* Reserves the space the pinned field covers at the end of the page. While typing the tab bar is gone
          and the field drops onto the keyboard: the page's room for the tab bar goes too, so the latest entry
          stays right above the field. */}
      <div
        aria-hidden
        style={{ height: (dockHeight ? dockHeight : 64) + keyboard }}
        className="max-[900px]:[html[data-typing]_&]:-mb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+0.75rem)]"
      />
      <ComposerDock anchor={column} onHeight={setDockHeight}>
        <NoteComposer
          draftKey={`clube-do-jogo:note-draft:${userId}:${gameId}`}
          disabled={!ready}
          editing={editing}
          onCancelEdit={() => setEditing(null)}
          onSubmit={submit}
        />
      </ComposerDock>
      <Confirm
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Excluir anotação?"
        message="Ela sai deste aparelho e da sua conta."
        confirmLabel="Excluir"
        destructive
        onConfirm={() => {
          const note = deleting;
          setDeleting(null);
          if (!note) return;
          if (editing?.id === note.id) setEditing(null);
          void state.remove(note.id);
        }}
      />
      <ImageGalleryDialog
        title={game ? `anotações de ${game.title}` : "anotações"}
        images={images}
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

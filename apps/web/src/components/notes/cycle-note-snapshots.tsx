"use client";

import { useMemo } from "react";
import { CloudOff, NotebookPen } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { ImageGalleryDialog } from "@/components/game-gallery";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog } from "@/hooks/use-url-state";
import { createClient } from "@/lib/supabase/client";
import type { Game, LocalNote } from "@/lib/types";
import { formatDayHeading } from "@/lib/when";
import { NotesTimelineSkeleton } from "./skeleton";
import { NoteEntry } from "./note-entry";
import { buildTimeline } from "./periods";

const NO_NOTES: LocalNote[] = [];

/**
 * The person's notes of a game as they were when a cycle of the open club closed
 * (`cycle_note_snapshots`), read-only. For the club's past-cycle page; the live journal is
 * `/jogos/<id>/anotacoes`.
 */
export function CycleNoteSnapshots({ game, month }: { game: Pick<Game, "id" | "title">; month: string }) {
  const { user, isDemo } = useApp();
  const { clubId } = useClub();
  const userId = user?.id;
  const enabled = Boolean(userId && clubId) || isDemo;
  const query = useStaleQuery<LocalNote[]>(
    `cycle-note-snapshots:${userId}:${month}:${game.id}`,
    async () => {
      if (isDemo) return [];
      const { data, error } = await createClient(clubId)
        .from("cycle_note_snapshots")
        .select("note_id,user_id,game_id,body,image_data_url,created_at,updated_at")
        .eq("user_id", userId!)
        .eq("cycle_month", month)
        .eq("game_id", game.id)
        .order("created_at");
      if (error) throw error;
      return (data || []).map(
        (note): LocalNote => ({
          id: note.note_id,
          userId: note.user_id,
          gameId: note.game_id,
          body: note.body,
          imageDataUrl: note.image_data_url || undefined,
          createdAt: note.created_at,
          updatedAt: note.updated_at,
        }),
      );
    },
    enabled,
  );
  const notes = enabled ? query.data : NO_NOTES;
  const gallery = useUrlDialog("gallery", { source: `notes-${game.id}-${month}` });
  const images = useMemo(
    () => (notes || []).flatMap((note) => (note.imageDataUrl ? [note.imageDataUrl] : [])),
    [notes],
  );
  const requested = Number(gallery.getParam("image") || 0);
  const galleryIndex = Number.isInteger(requested) && requested >= 0 && requested < images.length ? requested : 0;

  if (query.error && !notes)
    return (
      <EmptyState
        compact
        className="card max-w-none px-6"
        icon={<CloudOff />}
        title="Não foi possível carregar as anotações."
        action={
          <Button variant="tinted" size="sm" onClick={() => void query.refresh()}>
            Tentar novamente
          </Button>
        }
      />
    );
  return (
    <DelayedSkeleton loading={!notes} fallback={<NotesTimelineSkeleton />}>
      {notes?.length ? (
        <div className="space-y-6">
          {buildTimeline(notes, []).flatMap((segment) =>
            segment.days.map((day) => (
              <section key={day.key} aria-label={formatDayHeading(day.date)} className="space-y-2.5">
                <h3 className="px-1 text-footnote font-semibold text-label-2">{formatDayHeading(day.date)}</h3>
                {day.notes.map((note) => (
                  <NoteEntry
                    key={note.id}
                    note={note}
                    onOpenImage={(item) => gallery.show({ image: images.indexOf(item.imageDataUrl!) })}
                  />
                ))}
              </section>
            )),
          )}
          <ImageGalleryDialog
            title={`anotações de ${game.title}`}
            images={images}
            open={gallery.open}
            onOpenChange={(open) => {
              if (!open) gallery.close();
            }}
            activeIndex={galleryIndex}
            onActiveIndexChange={(index) => gallery.setParam("image", index)}
          />
        </div>
      ) : (
        <EmptyState
          compact
          className="card max-w-none px-6"
          icon={<NotebookPen />}
          title="Nenhuma anotação neste ciclo"
          message="Não havia anotações registradas quando o ciclo foi encerrado."
        />
      )}
    </DelayedSkeleton>
  );
}

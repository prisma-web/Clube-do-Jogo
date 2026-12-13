"use client";

import { useCycleNoteSnapshots } from "@clube-do-jogo/client";
import { useMemo } from "react";
import { CloudOff, NotebookPen } from "lucide-react";
import { ImageGalleryDialog } from "@/components/game-gallery";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { useUrlDialog } from "@/hooks/use-url-state";
import type { Game } from "@/lib/types";
import { formatDayHeading } from "@/lib/when";
import { NotesTimelineSkeleton } from "./skeleton";
import { NoteEntry } from "./note-entry";
import { buildTimeline, noteImages } from "@clube-do-jogo/domain";
import { useWebNoteImageUrls } from "@/lib/note-images";

export function CycleNoteSnapshots({ game, month }: { game: Pick<Game, "id" | "title">; month: string }) {
  const query = useCycleNoteSnapshots(game.id, month);
  const notes = query.data;
  const gallery = useUrlDialog("gallery", { source: `notes-${game.id}-${month}` });
  const imageUrls = useWebNoteImageUrls(notes || []);
  const gallerySet = useMemo(() => noteImages(notes || [], imageUrls), [imageUrls, notes]);
  const { images } = gallerySet;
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
          <Button variant="tinted" size="sm" onClick={() => void query.refetch()}>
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
            segment.entries.flatMap((day) => day.kind === "separator" ? [] : (
              <section key={day.key} aria-label={formatDayHeading(day.date)} className="space-y-2.5">
                <h3 className="px-1 text-footnote font-semibold text-label-2">{formatDayHeading(day.date)}</h3>
                {day.notes.map((note) => (
                  <NoteEntry
                    key={note.id}
                    note={note}
                    imageUrls={imageUrls}
                    onOpenImage={(item) => gallery.show({ image: Math.max(0, gallerySet.indexOf(item.id)) })}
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

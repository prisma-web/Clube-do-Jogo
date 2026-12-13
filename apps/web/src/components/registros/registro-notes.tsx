"use client";

import { notesOfRegistro, registroDateLabel, todayISO, type GameLog } from "@clube-do-jogo/domain";
import { NoteEntry } from "@/components/notes/note-entry";
import { NotesTimelineSkeleton } from "@/components/notes/skeleton";
import { useGameNotes } from "@/components/notes/use-game-notes";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import type { DiaryGame } from "@clube-do-jogo/data";
import { formatDayHeading } from "@/lib/when";
import { useWebNoteImageUrls } from "@/lib/note-images";

function Notes({ game, registro, registros }: { game: DiaryGame; registro: GameLog; registros: readonly GameLog[] }) {
  const { notes } = useGameNotes(game.id);
  const shown = notesOfRegistro(notes ?? [], registro, registros).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const imageUrls = useWebNoteImageUrls(shown);
  return (
    <DelayedSkeleton loading={!notes} fallback={<NotesTimelineSkeleton />}>
      <ul className="space-y-4">
        {shown.map((note) => (
          <li key={note.id}>
            <h3 className="mb-1.5 px-1 text-footnote font-semibold text-label-2">{formatDayHeading(note.createdAt)}</h3>
            <NoteEntry note={note} imageUrls={imageUrls} />
          </li>
        ))}
      </ul>
    </DelayedSkeleton>
  );
}

export function RegistroNotes({
  open,
  onOpenChange,
  ...props
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: DiaryGame;
  registro: GameLog;
  registros: readonly GameLog[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Anotações" description={registroDateLabel(props.registro, todayISO())}>
      <Notes {...props} />
    </Sheet>
  );
}

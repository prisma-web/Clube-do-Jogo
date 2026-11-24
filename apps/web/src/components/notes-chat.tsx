"use client";

import { ChevronRight, NotebookPen } from "lucide-react";
import Link from "@/components/app-link";
import type { Game } from "@/lib/types";
import { CycleNoteSnapshots } from "./notes/cycle-note-snapshots";

/**
 * Kept for the screens that still embed notes. With `snapshotMonth` it shows the notes saved when that
 * cycle closed (read-only, `CycleNoteSnapshots`); otherwise it points to the game's journal, which lives
 * on its own page (`/jogos/<id>/anotacoes`, `GameNotesJournal`).
 */
export function NotesChat({ game, snapshotMonth }: { game: Game; snapshotMonth?: string }) {
  if (snapshotMonth) return <CycleNoteSnapshots game={game} month={snapshotMonth} />;
  return (
    <Link
      href={`/jogos/${game.id}/anotacoes`}
      className="card flex min-h-[4.5rem] items-center gap-3 px-4 py-3 transition-colors hover:bg-fill-4"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-text">
        <NotebookPen aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-headline text-label">Minhas anotações</span>
        <span className="block truncate text-subhead text-label-2">Teorias, pistas e capturas deste jogo. Só você vê.</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-label-3" />
    </Link>
  );
}

"use client";

import { useParams } from "next/navigation";
import { GameNotesJournal } from "@/components/notes/game-notes-journal";

/** The person's journal of one game: personal notes (text and images), on a page of their own. */
export default function GameNotesPage() {
  const { id } = useParams<{ id: string }>();
  return <GameNotesJournal gameId={id} />;
}

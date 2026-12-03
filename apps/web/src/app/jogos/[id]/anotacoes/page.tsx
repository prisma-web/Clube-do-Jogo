"use client";

import { useParams } from "next/navigation";
import { GameNotesJournal } from "@/components/notes/game-notes-journal";

export default function GameNotesPage() {
  const { id } = useParams<{ id: string }>();
  return <GameNotesJournal gameId={id} />;
}

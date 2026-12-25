"use client";

import { WithRouteLink } from "@/components/link-target";
import Loading from "./loading";
import { GameNotesJournal } from "@/components/notes/game-notes-journal";

export default function GameNotesPage() {
  return <WithRouteLink kind="jogo" fallback={<Loading />}>{(id) => <GameNotesJournal gameId={id} />}</WithRouteLink>;
}

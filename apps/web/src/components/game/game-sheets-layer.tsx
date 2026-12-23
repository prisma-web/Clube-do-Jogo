"use client";

import { personal } from "@/components/diary/scope";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { closeAddToList, useAddToListRequest } from "@/components/game/add-to-list-store";
import { AddToVoteLayer } from "@/components/game/add-to-vote-sheet";
import { RegistroSheet } from "@/components/registros/registro-sheet";

export const GameSheetsLayer = personal(function GameSheetsLayer() {
  const { game, open } = useAddToListRequest();
  return (
    <>
      <RegistroSheet />
      <AddToVoteLayer />
      {game && <AddToListSheet key={game.id} open={open} onOpenChange={(next) => !next && closeAddToList()} game={game} />}
    </>
  );
});

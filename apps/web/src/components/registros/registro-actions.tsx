"use client";

import { useRef } from "react";
import { gameActions, latestRegistro, type GameAction, type GameRegistros } from "@clube-do-jogo/domain";
import { Button } from "@/components/ui/button";
import type { DiaryGame } from "@clube-do-jogo/data";
import { cn } from "@/lib/utils";
import { useGameActions } from "./use-game-actions";

const SECOND_TAP_MS = 600;

export function RegistroActions({
  game,
  registros,
  onRun,
  className,
}: {
  game: DiaryGame;
  registros: GameRegistros;
  onRun?: (action: GameAction) => void;
  className?: string;
}) {
  const { run } = useGameActions();
  const lastTap = useRef(Number.NEGATIVE_INFINITY);
  return (
    <div role="group" aria-label={`Registrar ${game.title}`} className={cn("flex flex-wrap gap-2", className)}>
      {gameActions(registros.status, latestRegistro(registros.registros)).map((action) => (
        <Button
          key={action.id}
          variant={action.primary ? "filled" : "gray"}
          className={cn("min-w-0 flex-auto px-2 text-subhead font-semibold", action.primary && "grow-[1.6]")}
          onClick={(event) => {
            if (event.timeStamp - lastTap.current < SECOND_TAP_MS) return;
            lastTap.current = event.timeStamp;
            onRun?.(action);
            void run(game, action);
          }}
        >
          {action.label}
        </Button>
      ))}
    </div>
  );
}

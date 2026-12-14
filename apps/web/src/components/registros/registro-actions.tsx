"use client";

import { useEffect, useRef, useState } from "react";
import { gameActions, latestRegistro, SAVE_POINT_MS, SAVE_POINT_REDUCED_MS, type GameAction, type GameRegistros } from "@clube-do-jogo/domain";
import { Button } from "@/components/ui/button";
import type { DiaryGame } from "@clube-do-jogo/data";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { cn } from "@/lib/utils";
import { SavePoint } from "./save-point";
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
  const [saving, setSaving] = useState<GameAction[] | null>(null);
  const settle = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const actions = saving ?? gameActions(registros.status, latestRegistro(registros.registros));
  return (
    <div role="group" aria-label={`Registrar ${game.title}`} className={cn("flex flex-wrap gap-2", className)}>
      {actions.map((action) => (
        <Button
          key={action.id}
          variant={action.primary ? "filled" : "gray"}
          className={cn("min-w-0 flex-auto px-2 text-subhead font-semibold", action.primary && "grow-[1.6]", saving && action.id === "start" && "save-point-playing")}
          onClick={(event) => {
            if (event.timeStamp - lastTap.current < SECOND_TAP_MS) return;
            lastTap.current = event.timeStamp;
            if (action.id !== "start") {
              void run(game, action);
              return onRun?.(action);
            }
            setSaving(actions);
            requestAnimationFrame(() => window.setTimeout(() => void run(game, action)));
            window.clearTimeout(settle.current);
            settle.current = window.setTimeout(
              () => {
                setSaving(null);
                onRun?.(action);
              },
              prefersReducedMotion() ? SAVE_POINT_REDUCED_MS : SAVE_POINT_MS,
            );
          }}
        >
          {action.id === "start" ? <span className="save-point-label">{action.label}</span> : action.label}
          {saving && action.id === "start" ? <SavePoint /> : null}
        </Button>
      ))}
    </div>
  );
}

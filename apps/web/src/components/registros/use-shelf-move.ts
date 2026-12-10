"use client";

import { useMemo, useRef } from "react";
import { actionForm, canWant, isOpenRegistro, latestRegistro, todayISO, type GameStatus } from "@clube-do-jogo/domain";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage } from "@/lib/diary";
import type { DiaryGame } from "@clube-do-jogo/data";
import { useGameActions } from "./use-game-actions";
import { useRegistroActions } from "./use-registros";

type Undo = () => Promise<unknown>;

export function useShelfMove() {
  const { load, act, saveForm, setWant, defaultVisibility } = useRegistroActions();
  const { edit } = useGameActions();
  const { show } = useToast();
  const moved = useRef(new Map<string, Undo>());

  return useMemo(() => {
    async function move(game: DiaryGame, target: GameStatus): Promise<Undo | null> {
      const [before, visibility] = await Promise.all([load(game.id), defaultVisibility()]);
      const latest = latestRegistro(before.registros);
      if (target === "want") {
        if (!canWant(before.status)) {
          show({ message: `Você já jogou ${game.title}` });
          return null;
        }
        await setWant(game, true, { quiet: true });
        return () => setWant(game, false, { quiet: true });
      }
      if (target === "playing" || target === "paused") {
        const continues = latest && (isOpenRegistro(latest) || latest.status_after === "abandoned");
        return act(game, continues ? (target === "playing" ? "resume" : "pause") : "start", {
          quiet: true,
          ...(target === "paused" && { status: "paused" }),
        });
      }
      const form = actionForm(latest ? "finish" : "add", { latest, newId: crypto.randomUUID(), today: todayISO(), visibility });
      return saveForm(game, { ...form, status: target }, before, { quiet: true });
    }

    const report = (error: unknown) => void show({ message: diaryErrorMessage(error), tone: "error" });
    return {
      start: () => moved.current.clear(),
      add: async (game: DiaryGame, target: GameStatus) => {
        const undo = await move(game, target).catch(report);
        if (undo) moved.current.set(game.id, undo);
      },
      takeBack: async (game: DiaryGame) => {
        const undo = moved.current.get(game.id);
        moved.current.delete(game.id);
        if (undo) return undo();
        const { status, registros } = await load(game.id);
        const latest = latestRegistro(registros);
        if (status === "want" || !latest) await setWant(game, false);
        else await edit(game, latest);
      },
    };
  }, [act, defaultVisibility, edit, load, saveForm, setWant, show]);
}

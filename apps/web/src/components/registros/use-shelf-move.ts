"use client";

import { useMemo, useRef } from "react";
import { alreadyPlayedLabel, latestRegistro, shelfMove, todayISO, type GameStatus } from "@clube-do-jogo/domain";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage } from "@/lib/diary";
import type { DiaryGame } from "@clube-do-jogo/data";
import { useGameActions } from "./use-game-actions";
import { useRegistroActions } from "@clube-do-jogo/client";

type Undo = () => Promise<unknown>;

export function useShelfMove() {
  const { load, act, saveForm, setWant, defaultVisibility } = useRegistroActions();
  const { edit } = useGameActions();
  const { show } = useToast();
  const moved = useRef(new Map<string, Undo>());

  return useMemo(() => {
    async function move(game: DiaryGame, target: GameStatus): Promise<Undo | null> {
      const [before, visibility] = await Promise.all([load(game.id), defaultVisibility()]);
      const plan = shelfMove(target, before, { newId: crypto.randomUUID(), today: todayISO(), visibility });
      if (plan.kind === "already-played") {
        show({ message: alreadyPlayedLabel(game.title) });
        return null;
      }
      if (plan.kind === "want") {
        await setWant(game, true, { quiet: true });
        return () => setWant(game, false, { quiet: true });
      }
      if (plan.kind === "act") return act(game, plan.action, { quiet: true, ...(plan.status && { status: plan.status }) });
      return saveForm(game, plan.form, before, { quiet: true });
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

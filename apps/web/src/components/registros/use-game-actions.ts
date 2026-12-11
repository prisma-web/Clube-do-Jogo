"use client";

import { useMemo } from "react";
import {
  actionForm,
  editForm,
  gameActionLabels,
  latestRegistro,
  registroLabels,
  todayISO,
  type FormActionId,
  type GameAction,
  type GameLog,
} from "@clube-do-jogo/domain";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage } from "@/lib/diary";
import type { DiaryGame } from "@clube-do-jogo/data";
import { openRegistroSheet } from "./registro-store";
import { useRegistroActions } from "@clube-do-jogo/client";

export function useGameActions() {
  const registros = useRegistroActions();
  const { show, dismiss } = useToast();
  return useMemo(() => {
    const report = (error: unknown) => void show({ message: diaryErrorMessage(error), tone: "error" });

    async function openForm(game: DiaryGame, action: FormActionId) {
      const [before, visibility] = await Promise.all([registros.load(game.id), registros.defaultVisibility()]);
      const latest = latestRegistro(before.registros);
      dismiss();
      openRegistroSheet({
        kind: "form",
        game,
        before,
        title: gameActionLabels[action],
        closing: action !== "rate",
        form: actionForm(action, { latest, newId: crypto.randomUUID(), today: todayISO(), visibility }),
      });
    }

    async function openRegistro(game: DiaryGame, registro: GameLog) {
      const before = await registros.load(game.id);
      const form = editForm(before.registros.find(({ id }) => id === registro.id) ?? registro);
      dismiss();
      openRegistroSheet({ kind: "form", game, before, title: registroLabels.edit, closing: false, form });
    }

    return {
      run: (game: DiaryGame, action: GameAction) => (action.opensForm ? openForm(game, action.id) : registros.act(game, action.id)).then(() => undefined, report),
      edit: (game: DiaryGame, registro: GameLog) => openRegistro(game, registro).catch(report),
      want: (game: DiaryGame, want: boolean) => registros.setWant(game, want).catch(report),
    };
  }, [dismiss, registros, show]);
}

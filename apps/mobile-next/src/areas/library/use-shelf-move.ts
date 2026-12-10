import { useMemo, useRef } from 'react';
import * as Crypto from 'expo-crypto';
import { useRegistroActions } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import { alreadyPlayedLabel, diaryErrorMessage, latestRegistro, shelfMove, todayISO, type GameStatus } from '@clube-do-jogo/domain';
import { toRegistroGame } from '@/components/registro-store';
import { useGameActions } from '@/components/use-game-actions';
import { toast } from '@/ui/overlayStore';

type Undo = () => Promise<unknown>;

export function useShelfMove() {
  const registros = useRegistroActions();
  const { edit } = useGameActions();
  const moved = useRef(new Map<string, Undo>());

  return useMemo(() => {
    async function move(game: DiaryGame, target: GameStatus): Promise<Undo | null> {
      const [before, visibility] = await Promise.all([registros.load(game.id), registros.defaultVisibility()]);
      const plan = shelfMove(target, before, { newId: Crypto.randomUUID(), today: todayISO(), visibility });
      if (plan.kind === 'already-played') {
        toast({ message: alreadyPlayedLabel(game.title) });
        return null;
      }
      if (plan.kind === 'want') {
        await registros.setWant(game.id, true, { quiet: true });
        return () => registros.setWant(game.id, false, { quiet: true });
      }
      if (plan.kind === 'act') return registros.act(game.id, plan.action, { quiet: true, ...(plan.status && { status: plan.status }) });
      return registros.saveForm(game.id, plan.form, before, { quiet: true });
    }
    const report = (error: unknown) => void toast({ message: diaryErrorMessage(error), tone: 'error' });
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
        const { status, registros: all } = await registros.load(game.id);
        const latest = latestRegistro(all);
        if (status === 'want' || !latest) await registros.setWant(game.id, false);
        else await edit(toRegistroGame(game), latest);
      },
    };
  }, [edit, registros]);
}

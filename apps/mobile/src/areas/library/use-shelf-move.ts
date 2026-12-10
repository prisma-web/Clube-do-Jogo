import { useMemo, useRef } from 'react';
import * as Crypto from 'expo-crypto';
import { useRegistroActions, type SaveOptions } from '@clube-do-jogo/client';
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
      if (plan.kind === 'want') return (await registros.setWant(game.id, true, { quiet: true })) ? () => registros.setWant(game.id, false, { quiet: true }) : null;
      let options: SaveOptions = { quiet: true };
      const saved = new Promise<boolean>((resolve) => {
        options = {
          quiet: true,
          onSaved: () => resolve(true),
          onFail: (message) => {
            toast({ message, tone: 'error' });
            resolve(false);
          },
        };
      });
      const undo = plan.kind === 'act' ? await registros.act(game.id, plan.action, { ...options, ...(plan.status && { status: plan.status }) }) : registros.saveForm(game.id, plan.form, before, options);
      return (await saved) ? undo : null;
    }
    const report = (error: unknown) => void toast({ message: diaryErrorMessage(error), tone: 'error' });
    return {
      start: () => moved.current.clear(),
      add: async (game: DiaryGame, target: GameStatus): Promise<boolean> => {
        const undo = await move(game, target).catch((error: unknown) => (report(error), null));
        if (undo) moved.current.set(game.id, undo);
        return !!undo;
      },
      takeBack: async (game: DiaryGame): Promise<boolean> => {
        const undo = moved.current.get(game.id);
        moved.current.delete(game.id);
        if (undo) {
          await undo();
          return true;
        }
        const { status, registros: all } = await registros.load(game.id);
        const latest = latestRegistro(all);
        if (status === 'want' || !latest) return registros.setWant(game.id, false);
        await edit(toRegistroGame(game), latest);
        return false;
      },
    };
  }, [edit, registros]);
}

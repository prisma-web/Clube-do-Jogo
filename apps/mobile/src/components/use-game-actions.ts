import { useMemo } from 'react';
import * as Crypto from 'expo-crypto';
import { useRegistroActions } from '@clube-do-jogo/client';
import { actionForm, diaryErrorMessage, editForm, gameActionLabels, latestRegistro, registroLabels, todayISO, type FormActionId, type GameAction, type GameLog } from '@clube-do-jogo/domain';
import { dismissToast, toast } from '@/ui/overlayStore';
import { openRegistroSheet, type RegistroGame } from './registro-store';

export function useGameActions() {
  const registros = useRegistroActions();
  return useMemo(() => {
    const report = (error: unknown) => void toast({ message: diaryErrorMessage(error), tone: 'error' });
    async function openForm(game: RegistroGame, action: FormActionId) {
      const [before, visibility] = await Promise.all([registros.load(game.id), registros.defaultVisibility()]);
      const latest = latestRegistro(before.registros);
      dismissToast();
      openRegistroSheet({
        kind: 'form',
        game,
        before,
        title: gameActionLabels[action],
        closing: action !== 'rate',
        form: actionForm(action, { latest, newId: Crypto.randomUUID(), today: todayISO(), visibility }),
      });
    }
    async function openRegistro(game: RegistroGame, registro: GameLog) {
      const before = await registros.load(game.id);
      const form = editForm(before.registros.find(({ id }) => id === registro.id) ?? registro);
      dismissToast();
      openRegistroSheet({ kind: 'form', game, before, title: registroLabels.edit, closing: false, form });
    }
    return {
      run: (game: RegistroGame, action: GameAction) => (action.opensForm ? openForm(game, action.id) : registros.act(game.id, action.id)).then(() => undefined, report),
      edit: (game: RegistroGame, registro: GameLog) => openRegistro(game, registro).catch(report),
      want: (game: RegistroGame, want: boolean) => registros.setWant(game.id, want).catch(report),
    };
  }, [registros]);
}

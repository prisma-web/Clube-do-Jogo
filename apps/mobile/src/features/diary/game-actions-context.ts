import { createContext, useContext } from 'react';
import type { GameAction, GameLog } from '@clube-do-jogo/domain';
import type { DiaryGame } from '@/state/diary-queries';
import type { IconName } from './status-meta';

export interface MenuExtra {
  label: string;
  icon: IconName;
  onPress: () => void;
}

export interface GameActions {
  run(game: DiaryGame, action: GameAction): void;
  edit(game: DiaryGame, registro: GameLog): void;
  want(game: DiaryGame, wanted: boolean): void;
  openList(game: DiaryGame): void;
  openMenu(game: DiaryGame, extra?: MenuExtra): void;
}

export const GameActionsContext = createContext<GameActions | null>(null);

export function useGameActions(): GameActions {
  const value = useContext(GameActionsContext);
  if (!value) throw new Error('useGameActions precisa estar dentro de GameActionsProvider.');
  return value;
}

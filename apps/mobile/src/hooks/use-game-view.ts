import { parseGameView, type GameView } from '@/components/game-grid-core';
import { usePersistentState } from './use-persistent-state';

const options = { parse: parseGameView };

export function useGameView() {
  return usePersistentState<GameView>('clube-do-jogo:mobile:discover-view', 'grid', options);
}

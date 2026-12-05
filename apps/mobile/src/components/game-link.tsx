import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigationContainerRef, usePathname, useRouter } from 'expo-router';
import { detourStatus, focusedRouteKey, isGamePath } from '@/lib/game-detour';

type OpenGame = (gameId: string) => void;

const GameDetourContext = createContext<OpenGame | null>(null);

export function gameHref(id: string) {
  return { pathname: '/(app)/jogos/[id]', params: { id } } as const;
}

export function useGameDetour(onGone?: () => void): { away: boolean; openGame: OpenGame } {
  const navigation = useNavigationContainerRef();
  const { push } = useRouter();
  const [origin, setOrigin] = useState<string | null>(null);
  const gone = useRef(onGone);

  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);

  useEffect(() => {
    if (origin === null) return;
    return navigation.addListener('state', () => {
      const status = detourStatus(origin, navigation.getRootState());
      if (status === 'away') return;
      setOrigin(null);
      if (status === 'gone') gone.current?.();
    });
  }, [navigation, origin]);

  const openGame = useCallback((gameId: string) => {
    const key = navigation.isReady() ? focusedRouteKey(navigation.getRootState()) : undefined;
    if (key) setOrigin(key);
    else gone.current?.();
    push(gameHref(gameId));
  }, [navigation, push]);

  return { away: origin !== null, openGame };
}

export function GameDetourProvider({ openGame, children }: { openGame: OpenGame; children: ReactNode }) {
  return <GameDetourContext.Provider value={openGame}>{children}</GameDetourContext.Provider>;
}

export function useOpenGame(): OpenGame {
  const detour = useContext(GameDetourContext);
  const { push } = useRouter();
  return useCallback((gameId: string) => (detour ? detour(gameId) : push(gameHref(gameId))), [detour, push]);
}

export function useGameIsOnScreen(gameId: string): boolean {
  return isGamePath(usePathname(), gameId);
}

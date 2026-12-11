import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SKELETON_FADE_MS } from '@clube-do-jogo/domain';

export const PageEntry = createContext(true);

export function usePageEntered(): boolean {
  return use(PageEntry);
}

export function AfterEntry({ children, fallback = null, className }: { children: ReactNode; fallback?: ReactNode; className?: string }) {
  const entered = usePageEntered();
  const [late] = useState(!entered);
  if (!entered) return fallback;
  if (!late) return className ? <Animated.View className={className}>{children}</Animated.View> : children;
  return (
    <Animated.View entering={FadeIn.duration(SKELETON_FADE_MS)} className={className}>
      {children}
    </Animated.View>
  );
}

export const REVEAL_FIRST = 12;
const REVEAL_STEP = 16;

export function useRevealCount(total: number, first = REVEAL_FIRST): number {
  const entered = usePageEntered();
  const [shown, setShown] = useState(first);
  useEffect(() => {
    if (!entered || shown >= total) return undefined;
    const idle = requestIdleCallback(() => setShown((count) => count + REVEAL_STEP), { timeout: 250 });
    return () => cancelIdleCallback(idle);
  }, [entered, shown, total]);
  return Math.min(total, shown);
}

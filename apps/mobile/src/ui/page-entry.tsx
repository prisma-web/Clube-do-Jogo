import { createContext, use, useState, type ReactNode } from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SKELETON_FADE_MS } from '@clube-do-jogo/domain';

export const PageEntry = createContext(true);
export const PageBody = createContext(true);

export function usePageEntered(): boolean {
  return use(PageEntry);
}

export function usePageBody(): boolean {
  return use(PageBody);
}

export function BodyGate({ children }: { children: ReactNode }) {
  return usePageBody() ? children : null;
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

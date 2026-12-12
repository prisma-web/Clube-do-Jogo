import { createContext, use, useEffect, useState, type ReactNode } from 'react';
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

export interface StageQueue {
  open: () => void;
  take: (show: () => void) => () => void;
  next: () => void;
}

export function createStageQueue(): StageQueue {
  let opened = false;
  let busy = false;
  let frame = 0;
  let current: (() => void) | null = null;
  const waiting: (() => void)[] = [];
  const pump = () => {
    frame = 0;
    current = waiting.shift() ?? null;
    busy = !!current;
    current?.();
  };
  const release = () => {
    current = null;
    busy = false;
    schedule();
  };
  const schedule = () => {
    if (!opened || busy || frame || !waiting.length) return;
    busy = true;
    frame = requestAnimationFrame(pump);
  };
  return {
    open() {
      opened = true;
      schedule();
    },
    take(show) {
      waiting.push(show);
      schedule();
      return () => {
        const at = waiting.indexOf(show);
        if (at >= 0) waiting.splice(at, 1);
        else if (current === show) release();
      };
    },
    next: release,
  };
}

const immediate: StageQueue = { open: () => undefined, take: (show) => (show(), () => undefined), next: () => undefined };

export const PageStages = createContext<StageQueue>(immediate);

export function AfterEntry({ children, fallback = null, className }: { children: ReactNode; fallback?: ReactNode; className?: string }) {
  const entered = usePageEntered();
  const stages = use(PageStages);
  const [late] = useState(!entered);
  const [shown, setShown] = useState(!late);
  useEffect(() => {
    if (shown) return undefined;
    return stages.take(() => setShown(true));
  }, [shown, stages]);
  useEffect(() => {
    if (shown && late) stages.next();
  }, [shown, late, stages]);
  if (!shown) return fallback;
  if (!late) return className ? <Animated.View className={className}>{children}</Animated.View> : children;
  return (
    <Animated.View entering={FadeIn.duration(SKELETON_FADE_MS)} className={className}>
      {children}
    </Animated.View>
  );
}

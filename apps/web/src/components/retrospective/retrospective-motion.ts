'use client';

import { useSyncExternalStore } from 'react';
import { useReducedMotion, type Transition } from 'motion/react';
import { easeOutSoft } from '@/lib/motion';

const APP_MOTION_EVENT = 'clube-reduce-motion';

export const EASE_OUT = easeOutSoft;

function subscribe(listener: () => void) {
  window.addEventListener(APP_MOTION_EVENT, listener);
  return () => window.removeEventListener(APP_MOTION_EVENT, listener);
}

export function useRetrospectiveReducedMotion(): boolean {
  const system = useReducedMotion();
  const app = useSyncExternalStore(subscribe, () => document.documentElement.dataset.reduceMotion === 'true', () => false);
  return Boolean(system) || app;
}

export function revealTransition(reduced: boolean, index = 0, step = 0.04): Transition {
  return reduced ? { duration: 0 } : { duration: 0.32, ease: EASE_OUT, delay: Math.min(index, 12) * step };
}

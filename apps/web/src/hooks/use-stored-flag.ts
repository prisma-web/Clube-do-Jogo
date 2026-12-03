'use client';

import { useCallback, useSyncExternalStore } from 'react';

const CHANGE_EVENT = 'clube-do-jogo:stored-flag-change';
const memory = new Set<string>();

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

function readFlag(key: string): boolean {
  if (memory.has(key)) return true;
  try {
    return window.localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

export function useStoredFlag(key: string, serverValue: boolean) {
  const value = useSyncExternalStore(subscribe, () => readFlag(key), () => serverValue);
  const raise = useCallback(() => {
    memory.add(key);
    try {
      window.localStorage.setItem(key, 'true');
    } catch {}
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [key]);
  return [value, raise] as const;
}

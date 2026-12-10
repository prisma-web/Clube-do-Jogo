import { useSyncExternalStore } from 'react';
import { createMMKV } from 'react-native-mmkv';

const store = createMMKV({ id: 'clube-do-jogo.prefs' });
const listeners = new Map<string, Set<() => void>>();

function notify(key: string) {
  for (const f of listeners.get(key) ?? []) f();
}

export function getPref<T>(key: string, fallback: T): T {
  const raw = store.getString(key);
  if (raw === undefined) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setPref<T>(key: string, value: T) {
  if (value === undefined) store.remove(key);
  else store.set(key, JSON.stringify(value));
  notify(key);
}

export function usePref<T>(key: string, fallback: T): [T, (value: T) => void] {
  const raw = useSyncExternalStore(
    (f) => {
      const set = listeners.get(key) ?? new Set();
      set.add(f);
      listeners.set(key, set);
      return () => void set.delete(f);
    },
    () => store.getString(key),
  );
  let value = fallback;
  if (raw !== undefined) {
    try {
      value = JSON.parse(raw) as T;
    } catch {
      value = fallback;
    }
  }
  return [value, (next: T) => setPref(key, next)];
}

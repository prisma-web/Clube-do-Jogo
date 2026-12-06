'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { createClient } from '../lib/supabase/client';

const PREFIX = 'clube-do-jogo:view:';
const CHANGE_EVENT = 'clube-do-jogo:stored-view-change';
const SCOPE_EVENT = 'clube-do-jogo:view-scope-change';

export const ANONYMOUS_SCOPE = 'anonymous';

export function scopeFromUserId(userId: string | null | undefined): string {
  return userId || ANONYMOUS_SCOPE;
}

export function buildStorageKey(scope: string, key: string): string {
  return `${PREFIX}${scope}:${key}`;
}

export interface ViewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readStoredValue<T>(storage: ViewStorage, scope: string, key: string, fallback: T): T {
  const raw = storage.getItem(buildStorageKey(scope, key));
  if (raw === null) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export function writeStoredValue<T>(
  storage: ViewStorage,
  scope: string,
  key: string,
  fallback: T,
  next: T | ((current: T) => T),
): T {
  const current = readStoredValue(storage, scope, key, fallback);
  const resolved = typeof next === 'function' ? (next as (current: T) => T)(current) : next;
  storage.setItem(buildStorageKey(scope, key), JSON.stringify(resolved));
  return resolved;
}

const SCOPE_KEY = `${PREFIX}last-scope`;
const PENDING = '\u0000pending';
const MISSING = '\u0000missing';

export function storedSnapshot(storage: ViewStorage, scope: string | null, key: string): string {
  if (scope === null) return PENDING;
  try {
    return storage.getItem(buildStorageKey(scope, key)) ?? MISSING;
  } catch {
    return MISSING;
  }
}

export const SERVER_SNAPSHOT = PENDING;

export function decodeSnapshot<T>(snapshot: string, fallback: T): { value: T; ready: boolean } {
  if (snapshot === PENDING) return { value: fallback, ready: false };
  if (snapshot === MISSING) return { value: fallback, ready: true };
  try {
    return { value: JSON.parse(snapshot) as T, ready: true };
  } catch {
    return { value: fallback, ready: true };
  }
}

let scope: string | null = null;
let scopeRead = false;
let scopeTrackingStarted = false;

function currentScope(): string | null {
  if (!scopeRead) {
    scopeRead = true;
    try {
      scope = window.localStorage.getItem(SCOPE_KEY);
    } catch {
      scope = null;
    }
  }
  return scope;
}

function startScopeTracking() {
  if (scopeTrackingStarted || typeof window === 'undefined') return;
  scopeTrackingStarted = true;
  const supabase = createClient();
  const applyScope = (userId: string | null | undefined) => {
    const next = scopeFromUserId(userId);
    try {
      window.localStorage.setItem(SCOPE_KEY, next);
    } catch {}
    if (next === currentScope()) return;
    scope = next;
    window.dispatchEvent(new Event(SCOPE_EVENT));
  };
  void supabase.auth.getSession().then(
    ({ data }) => applyScope(data.session?.user?.id),
    () => applyScope(currentScope() === ANONYMOUS_SCOPE ? null : currentScope()),
  );
  supabase.auth.onAuthStateChange((_event, session) => applyScope(session?.user?.id));
}

function subscribe(listener: () => void) {
  startScopeTracking();
  window.addEventListener('storage', listener);
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener(SCOPE_EVENT, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener(SCOPE_EVENT, listener);
  };
}

export function usePersistentState<T>(key: string, fallback: T) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => storedSnapshot(window.localStorage, currentScope(), key),
    () => SERVER_SNAPSHOT,
  );
  const { value, ready } = decodeSnapshot(snapshot, fallback);
  const setValue = useCallback((next: T | ((current: T) => T)) => {
    try {
      writeStoredValue(window.localStorage, currentScope() ?? ANONYMOUS_SCOPE, key, fallback, next);
    } catch {}
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [fallback, key]);
  return [value, setValue, ready] as const;
}

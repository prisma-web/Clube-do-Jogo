'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { usePersistentState } from './use-persistent-state';

const URL_CHANGE_EVENT = 'clube-do-jogo:url-change';
const OVERLAY_KEYS = ['modal', 'item', 'action', 'modalTab', 'source', 'image'] as const;

type UrlPatch = Record<string, string | number | null | undefined>;
type OverlayHistoryState = {
  __clubeOverlayId?: string;
  __clubeOverlayDepth?: number;
};

function subscribe(listener: () => void) {
  window.addEventListener('popstate', listener);
  window.addEventListener(URL_CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(URL_CHANGE_EVENT, listener);
  };
}

function getSnapshot() {
  return window.location.href;
}

function emitUrlChange() {
  window.dispatchEvent(new Event(URL_CHANGE_EVENT));
}

function patchUrl(patch: UrlPatch) {
  const url = new URL(window.location.href);
  Object.entries(patch).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  });
  return `${url.pathname}${url.search}${url.hash}`;
}

function pushUrl(patch: UrlPatch, state: Record<string, unknown> = {}) {
  const next = patchUrl(patch);
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history.pushState({ ...window.history.state, ...state }, '', next);
  emitUrlChange();
}

function replaceUrl(patch: UrlPatch) {
  const next = patchUrl(patch);
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history.replaceState(window.history.state, '', next);
  emitUrlChange();
}

/**
 * Rewrites query parameters of the current entry (no new history entry). For screen state that
 * must survive Back (a search typed in Explorar) without adding a step to the history.
 */
export function replaceUrlParams(patch: UrlPatch) {
  replaceUrl(patch);
}

export function useUrlParams() {
  const href = useSyncExternalStore(subscribe, getSnapshot, () => '');
  return useMemo(() => {
    if (!href) return new URLSearchParams();
    return new URL(href).searchParams;
  }, [href]);
}

export function useUrlTab<T extends string>(key: string, values: readonly T[], fallback: T) {
  const params = useUrlParams();
  const candidate = params.get(key);
  const storageScope = typeof window === 'undefined' ? key : `${window.location.pathname}:${key}`;
  const [stored, setStored] = usePersistentState<T>(`tab:${storageScope}`, fallback);
  const storedValue = values.includes(stored) ? stored : fallback;
  const value = values.includes(candidate as T) ? candidate as T : storedValue;
  useEffect(() => {
    if (values.includes(candidate as T) && candidate !== stored) setStored(candidate as T);
  }, [candidate, setStored, stored, values]);
  const setValue = useCallback((next: T) => {
    if (next === value) return;
    setStored(next);
    pushUrl({ [key]: next === fallback ? null : next }, { __clubeAppNavigation: true });
  }, [fallback, key, setStored, value]);
  return [value, setValue] as const;
}

export function useUrlDialog(id: string, match: Record<string, string> = {}) {
  const params = useUrlParams();
  const matches = params.get('modal') === id && Object.entries(match).every(([key, value]) => params.get(key) === value);

  const show = useCallback((extra: UrlPatch = {}) => {
    const clean = Object.fromEntries(OVERLAY_KEYS.map(key => [key, null]));
    const overlayId = crypto.randomUUID();
    pushUrl({ ...clean, modal: id, ...match, ...extra }, { __clubeOverlayId: overlayId, __clubeOverlayDepth: 1, __clubeAppNavigation: true });
  }, [id, match]);

  const close = useCallback(() => {
    const state = window.history.state as OverlayHistoryState | null;
    if (state?.__clubeOverlayId && state.__clubeOverlayDepth) {
      window.history.go(-state.__clubeOverlayDepth);
      return;
    }
    replaceUrl(Object.fromEntries(OVERLAY_KEYS.map(key => [key, null])));
  }, []);

  /**
   * Changes a parameter of the open dialog (the image shown, a step, a tab). Moving inside an overlay replaces
   * the entry, so Back closes the overlay instead of replaying every image or step seen in it; `push` is for a
   * step Back should really return to (rare).
   */
  const setParam = useCallback((key: string, value: string | number | null, options: { push?: boolean } = {}) => {
    if (!options.push) {
      replaceUrl({ [key]: value });
      return;
    }
    const state = window.history.state as OverlayHistoryState | null;
    pushUrl({ [key]: value }, state?.__clubeOverlayId ? {
      __clubeOverlayId: state.__clubeOverlayId,
      __clubeOverlayDepth: (state.__clubeOverlayDepth || 1) + 1,
      __clubeAppNavigation: true,
    } : { __clubeAppNavigation: true });
  }, []);

  return {
    open: matches,
    show,
    close,
    getParam: (key: string) => params.get(key),
    setParam,
  };
}

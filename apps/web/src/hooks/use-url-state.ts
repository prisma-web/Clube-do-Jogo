'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const URL_CHANGE_EVENT = 'clube-do-jogo:url-change';
const OVERLAY_KEYS = ['modal', 'item', 'action', 'modalTab', 'source', 'image', 'modalQuery', 'modalCollapsed'] as const;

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

export function emitUrlChange() {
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

export function useUrlText(key: string) {
  const value = useUrlParams().get(key) ?? '';
  const setValue = useCallback((next: string) => replaceUrl({ [key]: next }), [key]);
  return [value, setValue] as const;
}

export function useUrlQuery() {
  const params = useUrlParams();
  const setParams = useCallback((patch: UrlPatch) => {
    pushUrl(patch, { __clubeAppNavigation: true });
  }, []);
  return [params, setParams] as const;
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

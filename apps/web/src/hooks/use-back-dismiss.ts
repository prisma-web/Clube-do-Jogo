"use client";

import { useCallback, useEffect, useRef } from "react";

interface Watcher {
  onclose: ((event: Event) => void) | null;
  destroy(): void;
}
type WatcherCtor = new () => Watcher;
const getWatcher = () => (globalThis as unknown as { CloseWatcher?: WatcherCtor }).CloseWatcher;

const stack: Array<{ close: () => void }> = [];
export const hasBackDismiss = () => stack.length > 0;

export function useBackDismiss(open: boolean, onClose: () => void) {
  const callback = useRef(onClose);
  const current = useRef<{ close: () => void } | null>(null);
  useEffect(() => {
    callback.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const layer = { close: () => callback.current() };
    current.current = layer;
    stack.push(layer);
    const CW = getWatcher();
    let watcher: Watcher | null = null;
    try {
      watcher = CW ? new CW() : null;
    } catch {
    }
    if (watcher) watcher.onclose = () => layer.close();
    const onKey = (event: KeyboardEvent) => {
      if (watcher || event.key !== "Escape" || event.defaultPrevented) return;
      if (stack[stack.length - 1] !== layer) return;
      event.preventDefault();
      layer.close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      const index = stack.indexOf(layer);
      if (index >= 0) stack.splice(index, 1);
      watcher?.destroy();
      window.removeEventListener("keydown", onKey);
      if (current.current === layer) current.current = null;
    };
  }, [open]);
  return useCallback(() => current.current !== null && stack[stack.length - 1] === current.current, []);
}

export function escapeTopLayer() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}

const LEGACY_MODAL = '[role="dialog"][aria-modal="true"]:not([data-state])';

export function useModalCloseFallback() {
  useEffect(() => {
    let watcher: Watcher | null = null;
    let onKey: ((event: KeyboardEvent) => void) | null = null;
    const topmost = () => {
      const all = document.querySelectorAll<HTMLElement>(LEGACY_MODAL);
      return all.length ? all[all.length - 1] : null;
    };
    const closeTop = () => {
      topmost()?.querySelector<HTMLButtonElement>('button[aria-label^="Fechar"]')?.click();
    };
    const sync = () => {
      const open = Boolean(topmost());
      if (open && !watcher && !onKey) {
        const CW = getWatcher();
        try {
          watcher = CW ? new CW() : null;
        } catch {
          watcher = null;
        }
        if (watcher)
          watcher.onclose = () => {
            watcher = null;
            closeTop();
            queueMicrotask(sync);
          };
        else {
          onKey = (event) => {
            if (event.key === "Escape" && !event.defaultPrevented) closeTop();
          };
          window.addEventListener("keydown", onKey);
        }
      } else if (!open) {
        watcher?.destroy();
        watcher = null;
        if (onKey) window.removeEventListener("keydown", onKey);
        onKey = null;
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      watcher?.destroy();
      if (onKey) window.removeEventListener("keydown", onKey);
    };
  }, []);
}

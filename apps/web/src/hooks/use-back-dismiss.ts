"use client";

/**
 * Back dismisses the topmost overlay. The phone's Back (Android button or gesture) and Esc close the newest open
 * layer — menu, popover, action sheet, sheet, dialog, image viewer, hold wheel — before anything navigates; Back
 * leaves the page only once nothing is open (Android "predictive back", and Paulo's Time Tracker).
 *
 * Built on the platform's CloseWatcher (Chrome and installed PWAs on Android, desktop Chrome/Edge, Firefox from
 * 149): each open layer holds a watcher and the newest gets the request, so nested layers close one per Back. No
 * history entry is pushed for an ephemeral layer, which keeps the rest of the rules for free:
 * - closing it with its X, a tap outside or an item leaves no entry behind, so Back is never "spent" twice;
 * - Forward never reopens a menu;
 * - moving inside a layer (next image, a tab in a sheet) never adds steps to Back.
 * Overlays that live in the URL (`useUrlDialog`, `?modal=`) also register here: Chrome sends Back to the newest
 * watcher before it walks history, so a URL dialog without a watcher would let Back close the layer below it.
 * Their `onClose` goes back one entry (consuming the `?modal=` step), so the page entry underneath still reopens
 * the dialog when you return to it.
 *
 * Without CloseWatcher (Safari, older Firefox) Back keeps the browser's behaviour (URL dialogs still close on Back,
 * ephemeral layers do not) and Esc still closes the top layer through the keyboard fallback below.
 *
 * Radix layers handle Esc themselves and cancel the key, which keeps the watcher from closing a second layer.
 */
import { useEffect, useRef } from "react";

interface Watcher {
  onclose: ((event: Event) => void) | null;
  destroy(): void;
}
type WatcherCtor = new () => Watcher;
const getWatcher = () => (globalThis as unknown as { CloseWatcher?: WatcherCtor }).CloseWatcher;

const stack: Array<{ close: () => void }> = [];
/** Something is open that Back / Esc would close first. */
export const hasBackDismiss = () => stack.length > 0;

/** While `open`, Back / Esc runs `onClose` instead of navigating (the newest open layer gets the request). */
export function useBackDismiss(open: boolean, onClose: () => void) {
  const callback = useRef(onClose);
  useEffect(() => {
    callback.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const layer = { close: () => callback.current() };
    stack.push(layer);
    const CW = getWatcher();
    let watcher: Watcher | null = null;
    try {
      watcher = CW ? new CW() : null;
    } catch {
      // The document is not fully active (tearing down): nothing to watch.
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
    };
  }, [open]);
}

/** Closes the topmost Radix layer, for one whose open state isn't ours (e.g. an uncontrolled menu). */
export function escapeTopLayer() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}

const LEGACY_MODAL = '[role="dialog"][aria-modal="true"]:not([data-state])';

/** Older home-made dialogs (e.g. the quick voting deck) close on Esc and Back too. Mounted once in the shell. */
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

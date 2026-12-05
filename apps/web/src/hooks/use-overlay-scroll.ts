"use client";

import { useEffect } from "react";

const FIELD = "__clubeSheetScroll";
const SAVE_MS = 120;
const GIVE_UP_MS = 3_000;

type Saved = Record<string, number>;
type OverlayState = Record<string, unknown> & { __clubeOverlayId?: string };

function overlayKey(name: string) {
  const id = (window.history.state as OverlayState | null)?.__clubeOverlayId;
  return id ? `${id}:${name}` : null;
}

function savedTops(): Saved {
  const saved = (window.history.state as Record<string, unknown> | null)?.[FIELD];
  return saved && typeof saved === "object" ? (saved as Saved) : {};
}

function savedTop(key: string) {
  const top = savedTops()[key];
  return typeof top === "number" ? top : null;
}

export function useOverlayScroll(open: boolean, element: HTMLElement | null, name: string) {
  useEffect(() => {
    const key = open && element ? overlayKey(name) : null;
    if (!element || !key) return;
    let frame = 0;
    let restoring = false;
    const goal = savedTop(key);
    if (goal) {
      const until = performance.now() + GIVE_UP_MS;
      const restore = () => {
        element.scrollTop = goal;
        restoring = Math.abs(element.scrollTop - goal) > 1 && performance.now() < until;
        if (restoring) frame = requestAnimationFrame(restore);
      };
      restore();
    }
    let timer: number | undefined;
    const save = () => {
      window.clearTimeout(timer);
      if (restoring) return;
      timer = window.setTimeout(() => {
        if (overlayKey(name) !== key) return;
        window.history.replaceState({ ...window.history.state, [FIELD]: { ...savedTops(), [key]: Math.round(element.scrollTop) } }, "");
      }, SAVE_MS);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      restoring = false;
    };
    element.addEventListener("scroll", save, { passive: true });
    element.addEventListener("pointerdown", stop, { passive: true });
    element.addEventListener("wheel", stop, { passive: true });
    return () => {
      stop();
      window.clearTimeout(timer);
      element.removeEventListener("scroll", save);
      element.removeEventListener("pointerdown", stop);
      element.removeEventListener("wheel", stop);
    };
  }, [element, name, open]);
}

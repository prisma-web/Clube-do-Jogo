"use client";

import { useEffect, type RefObject } from "react";

const FIELD = "__clubeSheetScroll";
const SAVE_MS = 120;
const GIVE_UP_MS = 3_000;

type Saved = { key: string; top: number };
type OverlayState = Record<string, unknown> & { __clubeOverlayId?: string };

function overlayKey(name: string) {
  const id = (window.history.state as OverlayState | null)?.__clubeOverlayId;
  return id ? `${id}:${name}` : null;
}

function savedTop(key: string) {
  const saved = (window.history.state as Record<string, unknown> | null)?.[FIELD] as Saved | undefined;
  return saved?.key === key ? saved.top : null;
}

export function useOverlayScroll(open: boolean, body: RefObject<HTMLElement | null>, name: string) {
  useEffect(() => {
    const element = body.current;
    const key = open && element ? overlayKey(name) : null;
    if (!element || !key) return;
    let frame = 0;
    const goal = savedTop(key);
    if (goal) {
      const until = performance.now() + GIVE_UP_MS;
      const restore = () => {
        element.scrollTop = goal;
        if (Math.abs(element.scrollTop - goal) > 1 && performance.now() < until) frame = requestAnimationFrame(restore);
      };
      restore();
    }
    let timer: number | undefined;
    const save = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (overlayKey(name) !== key) return;
        window.history.replaceState({ ...window.history.state, [FIELD]: { key, top: Math.round(element.scrollTop) } }, "");
      }, SAVE_MS);
    };
    const stop = () => cancelAnimationFrame(frame);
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
  }, [body, name, open]);
}

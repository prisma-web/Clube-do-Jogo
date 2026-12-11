"use client";

import { useEffect, useRef, useState } from "react";
import { LOADER_DELAY_MS, LOADER_MIN_MS, loaderStep } from "@clube-do-jogo/domain";

export { LOADER_DELAY_MS, LOADER_MIN_MS };

const shownOnPath = new Map<string, number>();

function currentPath() {
  return typeof window === "undefined" ? null : window.location.pathname;
}

function alreadyShown() {
  const path = currentPath();
  return path !== null && (shownOnPath.get(path) ?? 0) > 0;
}

export function useDelayedFlag(value: boolean, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS) {
  const [shown, setShown] = useState(() => value && alreadyShown());
  const shownAt = useRef(0);
  useEffect(() => {
    const path = currentPath();
    if (!shown || path === null) return;
    if (!shownAt.current) shownAt.current = performance.now();
    shownOnPath.set(path, (shownOnPath.get(path) ?? 0) + 1);
    return () => {
      const left = (shownOnPath.get(path) ?? 1) - 1;
      if (left > 0) shownOnPath.set(path, left);
      else shownOnPath.delete(path);
    };
  }, [shown]);
  useEffect(() => {
    const step = loaderStep({ loading: value, shown, shownAt: shownAt.current, now: performance.now(), delay, minVisible });
    if (!step) return;
    const timer = window.setTimeout(() => {
      if (step.shown) shownAt.current = performance.now();
      setShown(step.shown);
    }, step.after);
    return () => window.clearTimeout(timer);
  }, [value, shown, delay, minVisible]);
  return shown;
}

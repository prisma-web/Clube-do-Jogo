"use client";

import { useEffect, useRef, useState } from "react";

export const LOADER_DELAY_MS = 400;
export const LOADER_MIN_MS = 500;

export function useDelayedFlag(value: boolean, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    let timer: number | undefined;
    if (value && !shown) {
      timer = window.setTimeout(() => {
        shownAt.current = performance.now();
        setShown(true);
      }, delay);
    } else if (!value && shown) {
      const left = minVisible - (performance.now() - shownAt.current);
      timer = window.setTimeout(() => setShown(false), Math.max(0, left));
    }
    return () => window.clearTimeout(timer);
  }, [value, shown, delay, minVisible]);
  return shown;
}

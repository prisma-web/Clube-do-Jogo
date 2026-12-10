"use client";

import { useEffect, useRef, useState } from "react";
import { LOADER_DELAY_MS, LOADER_MIN_MS, loaderStep } from "@clube-do-jogo/domain";

export { LOADER_DELAY_MS, LOADER_MIN_MS };

export function useDelayedFlag(value: boolean, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);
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

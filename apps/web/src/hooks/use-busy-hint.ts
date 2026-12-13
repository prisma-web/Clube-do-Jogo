"use client";

import { useEffect, useRef, useState } from "react";
import { loaderStep } from "@clube-do-jogo/domain";

export function useBusyHint(value: boolean) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    const step = loaderStep({ loading: value, shown, shownAt: shownAt.current, now: performance.now() });
    if (!step) return;
    const timer = window.setTimeout(() => {
      shownAt.current = step.shown ? performance.now() : 0;
      setShown(step.shown);
    }, step.after);
    return () => window.clearTimeout(timer);
  }, [value, shown]);
  return shown;
}

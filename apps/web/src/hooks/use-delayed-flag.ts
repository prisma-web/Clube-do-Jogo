"use client";

import { useEffect, useRef, useState } from "react";

export function useDelayedFlag(value: boolean, delay = 300, minVisible = 400) {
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

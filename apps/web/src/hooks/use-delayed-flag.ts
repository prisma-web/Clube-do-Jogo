"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Liga só depois de `delay` ms com `value` verdadeiro e, uma vez ligado, fica pelo menos `minVisible` ms.
 * É a regra do skeleton: respostas rápidas nunca mostram carregamento, e um skeleton visível não pisca.
 */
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

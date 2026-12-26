"use client";

import { startTransition, useDeferredValue, useEffect, useState } from "react";

const STEP = 16;

export function useGradualList<T>(items: readonly T[], first: number): readonly T[] {
  const settled = useDeferredValue(items);
  const [count, setCount] = useState(first);
  useEffect(() => {
    if (count < settled.length) startTransition(() => setCount((current) => current + Math.max(STEP, current >> 1)));
  }, [count, settled.length]);
  return count < settled.length ? settled.slice(0, count) : settled;
}

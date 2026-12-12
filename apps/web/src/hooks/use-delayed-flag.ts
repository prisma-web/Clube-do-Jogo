"use client";

import { useEffect, useRef, useState } from "react";
import { LOADER_DELAY_MS, LOADER_MIN_MS, loaderStep } from "@clube-do-jogo/domain";

export { LOADER_DELAY_MS, LOADER_MIN_MS };

const shownOnPath = new Map<string, { count: number; since: number }>();
const routeWaitSince = new Map<string, number>();

function currentPath() {
  return typeof window === "undefined" ? null : window.location.pathname;
}

export function noteRouteWait() {
  const path = currentPath();
  if (path === null) return () => {};
  const since = performance.now();
  routeWaitSince.set(path, since);
  return () => {
    if (routeWaitSince.get(path) === since) routeWaitSince.delete(path);
  };
}

function inherited() {
  const path = currentPath();
  if (path === null) return { shownSince: 0, waitSince: 0 };
  return { shownSince: shownOnPath.get(path)?.since ?? 0, waitSince: routeWaitSince.get(path) ?? 0 };
}

export function useDelayedFlag(value: boolean, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS) {
  const [carried] = useState(() => (value ? inherited() : { shownSince: 0, waitSince: 0 }));
  const [shown, setShown] = useState(() => carried.shownSince > 0);
  const shownAt = useRef(carried.shownSince);
  const waitSince = useRef(carried.waitSince);
  useEffect(() => {
    const path = currentPath();
    if (!shown || path === null) return;
    if (!shownAt.current) shownAt.current = performance.now();
    const entry = shownOnPath.get(path);
    if (entry) entry.count += 1;
    else shownOnPath.set(path, { count: 1, since: shownAt.current });
    return () => {
      const last = shownOnPath.get(path);
      if (last && --last.count <= 0) shownOnPath.delete(path);
    };
  }, [shown]);
  useEffect(() => {
    const step = loaderStep({ loading: value, shown, shownAt: shownAt.current, now: performance.now(), delay, minVisible });
    if (!step) return;
    const after = step.shown && waitSince.current ? Math.max(0, waitSince.current + delay - performance.now()) : step.after;
    const timer = window.setTimeout(() => {
      waitSince.current = 0;
      shownAt.current = step.shown ? performance.now() : 0;
      setShown(step.shown);
    }, after);
    return () => window.clearTimeout(timer);
  }, [value, shown, delay, minVisible]);
  return shown;
}

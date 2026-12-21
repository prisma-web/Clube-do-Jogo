"use client";

import { useSyncExternalStore } from "react";

export const DESKTOP_QUERY = "(min-width: 900px)";

function subscribe(listener: () => void) {
  const list = window.matchMedia(DESKTOP_QUERY);
  list.addEventListener("change", listener);
  return () => list.removeEventListener("change", listener);
}

export function useDesktop() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

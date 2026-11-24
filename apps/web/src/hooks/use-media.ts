"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Media query reativa. No servidor (e na hidratação) devolve `fallback`. */
export function useMedia(query: string, fallback = false) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}

/** Layout de desktop do shell (sidebar flutuante). */
export const DESKTOP_QUERY = "(min-width: 900px)";

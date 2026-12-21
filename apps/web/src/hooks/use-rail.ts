"use client";

import { useSyncExternalStore } from "react";
import { RAIL_KEY as KEY } from "@/lib/rail";

const EVENT = "clube-do-jogo:rail-change";

function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export function setRailWide(wide: boolean) {
  if (wide) document.documentElement.dataset.rail = "wide";
  else delete document.documentElement.dataset.rail;
  try {
    if (wide) window.localStorage.setItem(KEY, "wide");
    else window.localStorage.removeItem(KEY);
  } finally {
    window.dispatchEvent(new Event(EVENT));
  }
}

export function useRailWide() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.rail === "wide",
    () => false,
  );
}

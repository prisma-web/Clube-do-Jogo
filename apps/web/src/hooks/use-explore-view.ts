"use client";

import { useSyncExternalStore } from "react";

export type ExploreView = "grid" | "list";

const KEY = "clube-do-jogo:explorar-view";
const EVENT = "clube-do-jogo:explorar-view-change";

let memory: ExploreView | null = null;

function read(): ExploreView {
  try {
    return window.localStorage.getItem(KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(EVENT, listener);
  };
}

export function setExploreView(view: ExploreView) {
  try {
    if (view === "list") window.localStorage.setItem(KEY, "list");
    else window.localStorage.removeItem(KEY);
  } catch {
    memory = view;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useExploreView() {
  const view = useSyncExternalStore(subscribe, () => memory ?? read(), () => "grid" as ExploreView);
  return [view, setExploreView] as const;
}

"use client";

import { useSyncExternalStore } from "react";

/**
 * How Explorar shows the games: `grid` (cover cards, the default) or `list` (compact rows with a small cover). A
 * device preference, like the theme: kept in localStorage under one key (not per account), so a phone can stay on the
 * list while a desktop keeps the grid. Explorar only renders after the session is known (never from the server's
 * HTML), so the stored value is read before its first paint and the page never flashes from one view to the other.
 */
export type ExploreView = "grid" | "list";

const KEY = "clube-do-jogo:explorar-view";
const EVENT = "clube-do-jogo:explorar-view-change";

/** Used only when storage is blocked (private window): the choice lasts until the page reloads. */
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

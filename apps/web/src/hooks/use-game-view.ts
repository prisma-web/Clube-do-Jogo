"use client";

import { useSyncExternalStore } from "react";

export type GameView = "grid" | "list";

const KEY = "clube-do-jogo:explorar-view";
const EVENT = "clube-do-jogo:explorar-view-change";

let memory: GameView | null = null;

function read(): GameView {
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

export function setGameView(view: GameView) {
  try {
    if (view === "list") window.localStorage.setItem(KEY, "list");
    else window.localStorage.removeItem(KEY);
  } catch {
    memory = view;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useGameView() {
  const view = useSyncExternalStore(subscribe, () => memory ?? read(), () => "grid" as GameView);
  return [view, setGameView] as const;
}

"use client";

import { useSyncExternalStore } from "react";

const SIGNS = ["pointerdown", "keydown", "focusin", "click"] as const;

let engaged = false;
const listeners = new Set<() => void>();

function engage() {
  engaged = true;
  for (const sign of SIGNS) window.removeEventListener(sign, engage, true);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  if (!engaged && !listeners.size) for (const sign of SIGNS) window.addEventListener(sign, engage, true);
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function WhenEngaged({ now = false, children }: { now?: boolean; children: React.ReactNode }) {
  const used = useSyncExternalStore(
    subscribe,
    () => engaged,
    () => false,
  );
  return used || now ? children : null;
}

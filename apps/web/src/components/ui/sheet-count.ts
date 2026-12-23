"use client";

import { useEffect, useSyncExternalStore } from "react";

let openSheets = 0;
const sheetListeners = new Set<() => void>();
const subscribeSheets = (listener: () => void) => {
  sheetListeners.add(listener);
  return () => void sheetListeners.delete(listener);
};

export function useSheetOpen() {
  return useSyncExternalStore(
    subscribeSheets,
    () => openSheets > 0,
    () => false,
  );
}

export function useOpenSheetCount(open: boolean) {
  useEffect(() => {
    if (!open) return;
    openSheets += 1;
    sheetListeners.forEach((listener) => listener());
    return () => {
      openSheets -= 1;
      sheetListeners.forEach((listener) => listener());
    };
  }, [open]);
}

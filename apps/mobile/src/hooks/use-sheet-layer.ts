import { useCallback, useRef, useState } from 'react';

export const SHEET_SWITCH_MS = 320;

export function useSheetLayer<T>(initial: T | null = null): { layer: T | null; open: (next: T) => void; close: () => void } {
  const [layer, setLayerState] = useState<T | null>(initial);
  const current = useRef<T | null>(initial);
  const switching = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setLayer = useCallback((next: T | null) => {
    current.current = next;
    setLayerState(next);
  }, []);
  const close = useCallback(() => setLayer(null), [setLayer]);
  const open = useCallback((next: T) => {
    if (switching.current) clearTimeout(switching.current);
    if (!current.current) {
      setLayer(next);
      return;
    }
    setLayer(null);
    switching.current = setTimeout(() => setLayer(next), SHEET_SWITCH_MS);
  }, [setLayer]);
  return { layer, open, close };
}

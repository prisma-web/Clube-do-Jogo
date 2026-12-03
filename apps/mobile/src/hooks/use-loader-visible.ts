import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createLoaderRegistry, planLoader } from './loader-timing';

export function useLoaderVisible(pending: boolean): boolean {
  const [shown, setShown] = useState(false);
  const pendingSince = useRef(0);
  const shownSince = useRef(0);
  const wasPending = useRef(false);

  useEffect(() => {
    const now = Date.now();
    if (pending && !wasPending.current) pendingSince.current = now;
    wasPending.current = pending;
    const plan = planLoader({ pending, shown, pendingSince: pendingSince.current, shownSince: shownSince.current, now });
    if (plan.shown === shown && plan.recheckIn === null) return;
    const timer = setTimeout(() => {
      if (!shown) shownSince.current = Date.now();
      setShown(!shown);
    }, plan.shown === shown ? plan.recheckIn ?? 0 : 0);
    return () => clearTimeout(timer);
  }, [pending, shown]);

  return shown;
}

export function useLoadingHold(pending: boolean): { hold: boolean; visible: boolean } {
  const visible = useLoaderVisible(pending);
  return { hold: pending || visible, visible };
}

const registry = createLoaderRegistry();
let nextLoaderId = 0;

export function useSingleLoader(active: boolean): boolean {
  const [id] = useState(() => ++nextLoaderId);
  useEffect(() => {
    if (!active) return;
    registry.enter(id);
    return () => registry.leave(id);
  }, [active, id]);
  const first = useSyncExternalStore(registry.subscribe, registry.first, registry.first);
  return active && first === id;
}
